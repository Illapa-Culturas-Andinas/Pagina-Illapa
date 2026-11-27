/** TER-34/42/44 · Database authority for the runtime role.
 *
 * The CMS runs with one PostgreSQL role for every person, so the database cannot
 * authenticate people. What it can do, and this migration adds, is refuse rows
 * that are inconsistent with the governance data it already holds: every
 * editorial event, revision, resource pointer and media transition must name a
 * current member with the right role on the right site, follow the state machine,
 * respect author/reviewer separation and the TER-44 policy fixed at submission.
 * Together with the role separation (`illapa_apply_privileges`, provisioning in
 * infrastructure/database/roles.sql) a stolen runtime credential can no longer
 * fabricate a publication out of nothing or disable these checks; it can still
 * impersonate real members who hold the required roles (see
 * docs/security/DATABASE_ROLES.md). Owner and superuser remain outside the
 * trust boundary.
 *
 * Additive: existing rows are not re-validated; only new writes are checked.
 */
import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  -- Audit writers become owner-executed so the runtime role needs no INSERT on their tables.
  ALTER FUNCTION illapa_declarative_entry_audit() SECURITY DEFINER;
  ALTER FUNCTION illapa_declarative_definition_seal() SECURITY DEFINER;
  ALTER FUNCTION illapa_membership_audit() SECURITY DEFINER;

  CREATE FUNCTION illapa_has_site_role(p_user integer, p_site integer, p_role text) RETURNS boolean
  LANGUAGE sql STABLE AS $fn$
    SELECT EXISTS (SELECT 1 FROM site_memberships m JOIN users u ON u.id = m.user_id
      WHERE m.user_id = p_user AND m.site_id = p_site AND m.role::text = p_role
      AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP))
  $fn$;

  -- Last active administrator: no deletion, demotion or lock beyond the
  -- authentication lockout window (Payload lockTime is 10 minutes; see Users.ts).
  CREATE OR REPLACE FUNCTION illapa_protect_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    DECLARE was_active boolean; stays_active boolean;
    BEGIN
      was_active := OLD.role = 'administrator' AND (OLD.lock_until IS NULL OR OLD.lock_until <= CURRENT_TIMESTAMP);
      stays_active := TG_OP = 'UPDATE' AND NEW.role = 'administrator'
        AND (NEW.lock_until IS NULL OR NEW.lock_until <= CURRENT_TIMESTAMP
          OR NEW.lock_until <= CURRENT_TIMESTAMP + interval '15 minutes');
      IF was_active AND NOT stays_active AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'administrator' AND id <> OLD.id
          AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)) THEN
        RAISE EXCEPTION 'The last administrator cannot be revoked' USING ERRCODE = '23514';
      END IF;
      IF OLD.role = 'administrator' AND (TG_OP = 'DELETE' OR NEW.role <> 'administrator') THEN
        DELETE FROM users_sessions WHERE _parent_id = OLD.id;
      END IF;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END
  $fn$;

  -- TER-44 governance rows: same authority as before, plus the rules the
  -- collection hooks enforce (consecutive version, frozen archived sites).
  CREATE OR REPLACE FUNCTION illapa_governance_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    DECLARE v_status text;
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = NEW.actor
          AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)
          AND (u.role = 'administrator' OR TG_TABLE_NAME = 'editorial_policies' AND EXISTS (
            SELECT 1 FROM editorial_policy_managers m WHERE m.user_id = u.id AND m.site_key = NEW.site_key))) THEN
        RAISE EXCEPTION 'Current governance authority required' USING ERRCODE = '23514';
      END IF;
      SELECT status::text INTO v_status FROM sites WHERE site_id = NEW.site_key FOR SHARE;
      IF TG_TABLE_NAME = 'editorial_policies' THEN
        IF v_status = 'archived' THEN RAISE EXCEPTION 'Archived site' USING ERRCODE = '23514'; END IF;
        IF NEW.revision <> (SELECT COALESCE(max(revision), 0) + 1 FROM editorial_policies
            WHERE site_key = NEW.site_key AND model = NEW.model) THEN
          RAISE EXCEPTION 'Next consecutive policy version required' USING ERRCODE = '23514';
        END IF;
      ELSIF NEW.decision::text = 'grant' AND v_status = 'archived' THEN
        RAISE EXCEPTION 'Archived site' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;

  -- Revision evidence is written by a current editor of its site; a declarative
  -- revision must be the trigger-made snapshot of that same write.
  CREATE FUNCTION illapa_editorial_revision_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF NOT illapa_has_site_role(NEW.author_id, NEW.site_id, 'editor') THEN
        RAISE EXCEPTION 'Current site editor required' USING ERRCODE = '23514';
      END IF;
      IF NEW.collection = 'declarative-entries' AND NOT EXISTS (SELECT 1 FROM declarative_events
          WHERE collection = 'declarative-entries' AND document_id::text = NEW.document_id AND revision::text = NEW.version_id
          AND site_id = NEW.site_id AND actor_id = NEW.author_id) THEN
        RAISE EXCEPTION 'Declarative snapshot required' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;

  -- The working pointer may only name recorded evidence of the same site and author.
  CREATE FUNCTION illapa_editorial_resource_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF TG_OP = 'UPDATE' AND (NEW.collection <> OLD.collection OR NEW.document_id <> OLD.document_id OR NEW.site_id <> OLD.site_id) THEN
        RAISE EXCEPTION 'Stable editorial identity required' USING ERRCODE = '23514';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM editorial_revisions WHERE collection = NEW.collection AND document_id = NEW.document_id
          AND version_id = NEW.version_id AND site_id = NEW.site_id AND author_id = NEW.author_id) THEN
        RAISE EXCEPTION 'Recorded revision required' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;

  -- The ledger the public reads trust. Re-derives the state of the named revision
  -- from earlier events, independently of editorial_resources.state.
  CREATE FUNCTION illapa_editorial_event_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    DECLARE
      res editorial_resources; rev editorial_revisions; pol editorial_policies;
      v_site_key text; v_status text; needed text; last_action text; round_id bigint; round_policy integer;
      approvers integer[]; required integer; declarative boolean := NEW.collection = 'declarative-entries';
    BEGIN
      SELECT * INTO res FROM editorial_resources WHERE collection = NEW.collection AND document_id = NEW.document_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Editorial resource required' USING ERRCODE = '23514'; END IF;
      SELECT * INTO rev FROM editorial_revisions WHERE collection = NEW.collection AND document_id = NEW.document_id AND version_id = NEW.version_id;
      IF NOT FOUND OR rev.site_id <> res.site_id THEN RAISE EXCEPTION 'Same-site revision evidence required' USING ERRCODE = '23514'; END IF;
      needed := CASE WHEN NEW.action IN ('approve', 'reject') THEN 'reviewer'
        WHEN NEW.action IN ('publish', 'withdraw', 'archive') THEN 'publisher' ELSE 'editor' END;
      IF NOT illapa_has_site_role(NEW.actor_id, res.site_id, needed) THEN
        RAISE EXCEPTION 'Current site role required' USING ERRCODE = '23514';
      END IF;
      SELECT site_id, status::text INTO v_site_key, v_status FROM sites WHERE id = res.site_id FOR SHARE;
      IF v_status = 'archived' OR NEW.action = 'publish' AND v_status <> 'active' THEN
        RAISE EXCEPTION 'Site lifecycle does not allow this editorial action' USING ERRCODE = '23514';
      END IF;
      IF declarative AND EXISTS (SELECT 1 FROM editorial_events WHERE collection = NEW.collection
          AND document_id = NEW.document_id AND action = 'archive') THEN
        RAISE EXCEPTION 'Archived records are frozen' USING ERRCODE = '23514';
      END IF;
      IF NEW.action <> 'withdraw' AND res.version_id <> NEW.version_id THEN
        RAISE EXCEPTION 'Current revision required' USING ERRCODE = '23514';
      END IF;
      IF NEW.action <> 'submit' AND NEW.policy_id IS NOT NULL THEN
        RAISE EXCEPTION 'Only submissions select a policy' USING ERRCODE = '23514';
      END IF;
      SELECT action INTO last_action FROM editorial_events WHERE collection = NEW.collection
        AND document_id = NEW.document_id AND version_id = NEW.version_id ORDER BY id DESC LIMIT 1;
      SELECT id, policy_id INTO round_id, round_policy FROM editorial_events WHERE collection = NEW.collection
        AND document_id = NEW.document_id AND version_id = NEW.version_id AND action = 'submit' ORDER BY id DESC LIMIT 1;
      IF round_policy IS NOT NULL THEN SELECT * INTO pol FROM editorial_policies WHERE id = round_policy; END IF;
      required := COALESCE(pol.reviewers::integer, 1);
      SELECT COALESCE(array_agg(actor_id ORDER BY id), '{}') INTO approvers FROM editorial_events WHERE collection = NEW.collection
        AND document_id = NEW.document_id AND version_id = NEW.version_id AND action = 'approve' AND id > COALESCE(round_id, 0);

      IF NEW.action IN ('create', 'edit') THEN
        IF last_action IS NOT NULL OR rev.author_id <> NEW.actor_id THEN
          RAISE EXCEPTION 'The revision author records its creation once' USING ERRCODE = '23514';
        END IF;
      ELSIF NEW.action = 'submit' THEN
        -- NULL: a record adopted as a draft without inventing events (TER-42 publication migration).
        IF last_action IS NOT NULL AND last_action NOT IN ('create', 'edit', 'return', 'reject', 'withdraw') THEN
          RAISE EXCEPTION 'Draft or rejected version required' USING ERRCODE = '23514';
        END IF;
        IF NEW.policy_id IS DISTINCT FROM (SELECT p.id FROM editorial_policies p WHERE p.site_key = v_site_key
            AND p.model::text = NEW.collection ORDER BY p.revision DESC LIMIT 1) THEN
          RAISE EXCEPTION 'Submission must fix the current policy' USING ERRCODE = '23514';
        END IF;
      ELSIF NEW.action IN ('approve', 'reject') THEN
        IF last_action IS NULL OR last_action NOT IN ('submit', 'approve') OR cardinality(approvers) >= required THEN
          RAISE EXCEPTION 'Version must be in review' USING ERRCODE = '23514';
        END IF;
        IF NEW.actor_id = rev.author_id OR declarative AND EXISTS (SELECT 1 FROM declarative_events
            WHERE collection = 'declarative-entries' AND document_id::text = NEW.document_id AND actor_id = NEW.actor_id) THEN
          RAISE EXCEPTION 'Author cannot review their own version' USING ERRCODE = '23514';
        END IF;
        IF NEW.actor_id = ANY (approvers) THEN RAISE EXCEPTION 'Reviewer already voted in this round' USING ERRCODE = '23514'; END IF;
        IF NEW.action = 'approve' AND pol.extra_reviewer_role IS NOT NULL
            AND NOT illapa_has_site_role(NEW.actor_id, res.site_id, pol.extra_reviewer_role::text) THEN
          RAISE EXCEPTION 'Policy role required' USING ERRCODE = '23514';
        END IF;
      ELSIF NEW.action = 'return' THEN
        IF last_action IS NULL OR last_action NOT IN ('submit', 'approve', 'reject') THEN
          RAISE EXCEPTION 'Review state required' USING ERRCODE = '23514';
        END IF;
      ELSIF NEW.action = 'publish' THEN
        IF last_action IS DISTINCT FROM 'approve' OR round_id IS NULL THEN
          RAISE EXCEPTION 'Current approval required' USING ERRCODE = '23514';
        END IF;
        IF pol.review_only THEN RAISE EXCEPTION 'Policy does not allow publication' USING ERRCODE = '23514'; END IF;
        IF (SELECT count(DISTINCT a) FROM unnest(approvers) a) < required THEN
          RAISE EXCEPTION 'Reviewer quorum required' USING ERRCODE = '23514';
        END IF;
        IF EXISTS (SELECT 1 FROM unnest(approvers) a WHERE a = rev.author_id OR NOT illapa_has_site_role(a, res.site_id, 'reviewer')
            OR pol.extra_reviewer_role IS NOT NULL AND NOT illapa_has_site_role(a, res.site_id, pol.extra_reviewer_role::text)) THEN
          RAISE EXCEPTION 'Review authority changed; return and resubmit' USING ERRCODE = '23514';
        END IF;
        IF pol.independent_publisher AND (NEW.actor_id = rev.author_id OR NEW.actor_id = ANY (approvers)
            OR declarative AND EXISTS (SELECT 1 FROM declarative_events WHERE collection = 'declarative-entries'
              AND document_id::text = NEW.document_id AND actor_id = NEW.actor_id)) THEN
          RAISE EXCEPTION 'Independent publisher required' USING ERRCODE = '23514';
        END IF;
      ELSIF NEW.action = 'withdraw' THEN
        IF NOT declarative OR (SELECT action || ':' || version_id FROM editorial_events WHERE collection = NEW.collection
            AND document_id = NEW.document_id AND action IN ('publish', 'withdraw', 'archive') ORDER BY id DESC LIMIT 1)
            IS DISTINCT FROM 'publish:' || NEW.version_id THEN
          RAISE EXCEPTION 'No public publication to withdraw' USING ERRCODE = '23514';
        END IF;
      ELSIF NEW.action = 'archive' THEN
        IF NOT declarative THEN RAISE EXCEPTION 'Unsupported editorial action' USING ERRCODE = '23514'; END IF;
      ELSE
        RAISE EXCEPTION 'Unsupported editorial action' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;

  CREATE TRIGGER illapa_editorial_events_lock BEFORE INSERT ON editorial_events FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_editorial_event_authority BEFORE INSERT ON editorial_events FOR EACH ROW EXECUTE FUNCTION illapa_editorial_event_authority();
  CREATE TRIGGER retained_editorial_events BEFORE TRUNCATE ON editorial_events FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER illapa_editorial_revisions_lock BEFORE INSERT ON editorial_revisions FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_editorial_revision_authority BEFORE INSERT ON editorial_revisions FOR EACH ROW EXECUTE FUNCTION illapa_editorial_revision_authority();
  CREATE TRIGGER retained_editorial_revisions BEFORE TRUNCATE ON editorial_revisions FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER illapa_editorial_resources_lock BEFORE INSERT OR UPDATE OR DELETE ON editorial_resources FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_editorial_resource_authority BEFORE INSERT OR UPDATE ON editorial_resources FOR EACH ROW EXECUTE FUNCTION illapa_editorial_resource_authority();
  CREATE TRIGGER retained_editorial_resources BEFORE DELETE ON editorial_resources FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER retained_editorial_resources_truncate BEFORE TRUNCATE ON editorial_resources FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();

  -- TER-11 media: transitions, reviewer separation and the event that names the actor.
  CREATE FUNCTION illapa_media_state_action(p_state text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
    SELECT CASE p_state WHEN 'in-review' THEN 'submit' WHEN 'returned' THEN 'return' WHEN 'approved' THEN 'approve'
      WHEN 'published' THEN 'publish' WHEN 'superseded' THEN 'supersede' WHEN 'draft' THEN 'correct' END
  $fn$;

  CREATE FUNCTION illapa_media_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF TG_OP = 'INSERT' THEN
        IF NEW.state IS DISTINCT FROM 'draft' OR NOT illapa_has_site_role(NEW.author_id, NEW.site_id, 'editor') THEN
          RAISE EXCEPTION 'Current site editor must create a draft' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
      END IF;
      IF NEW.state IS NOT DISTINCT FROM OLD.state AND NEW.reviewer_id IS NOT DISTINCT FROM OLD.reviewer_id THEN RETURN NEW; END IF;
      IF (OLD.state, NEW.state) NOT IN (('draft', 'in-review'), ('in-review', 'returned'), ('in-review', 'approved'),
          ('approved', 'published'), ('returned', 'superseded')) THEN
        RAISE EXCEPTION 'Invalid media transition' USING ERRCODE = '23514';
      END IF;
      IF NEW.state = 'approved' THEN
        IF NEW.reviewer_id IS NULL OR NEW.reviewer_id = NEW.author_id OR NOT illapa_has_site_role(NEW.reviewer_id, NEW.site_id, 'reviewer') THEN
          RAISE EXCEPTION 'Independent current reviewer required' USING ERRCODE = '23514';
        END IF;
      ELSIF NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id THEN
        RAISE EXCEPTION 'Reviewer is set only by approval' USING ERRCODE = '23514';
      END IF;
      IF NEW.state = 'published' AND (NOT illapa_has_site_role(NEW.reviewer_id, NEW.site_id, 'reviewer')
          OR (SELECT status::text FROM sites WHERE id = NEW.site_id) <> 'active') THEN
        RAISE EXCEPTION 'Active site and current reviewer required' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;

  -- Deferred: a state change must be accompanied, before commit, by the event of its actor.
  CREATE FUNCTION illapa_media_transition_evidence() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF NEW.state IS DISTINCT FROM OLD.state AND NOT EXISTS (SELECT 1 FROM media_events WHERE media_id = NEW.id
          AND revision = NEW.revision AND action = illapa_media_state_action(NEW.state)) THEN
        RAISE EXCEPTION 'Media transition requires its event' USING ERRCODE = '23514';
      END IF;
      RETURN NULL;
    END
  $fn$;

  CREATE FUNCTION illapa_media_event_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    DECLARE m media; needed text;
    BEGIN
      SELECT * INTO m FROM media WHERE id = NEW.media_id;
      IF NOT FOUND OR m.revision IS DISTINCT FROM NEW.revision THEN RAISE EXCEPTION 'Current media revision required' USING ERRCODE = '23514'; END IF;
      needed := CASE WHEN NEW.action IN ('approve', 'return') THEN 'reviewer' WHEN NEW.action IN ('publish', 'withdraw') THEN 'publisher' ELSE 'editor' END;
      IF NOT illapa_has_site_role(NEW.actor_id, m.site_id, needed) THEN RAISE EXCEPTION 'Current site role required' USING ERRCODE = '23514'; END IF;
      IF NEW.action = 'withdraw' THEN
        IF m.state <> 'published' OR NOT EXISTS (SELECT 1 FROM media_withdrawals WHERE media_id = m.id AND actor_id = NEW.actor_id) THEN
          RAISE EXCEPTION 'Recorded withdrawal required' USING ERRCODE = '23514';
        END IF;
      ELSIF illapa_media_state_action(m.state) IS DISTINCT FROM NEW.action THEN
        RAISE EXCEPTION 'Event does not match the media state' USING ERRCODE = '23514';
      ELSIF NEW.action IN ('approve', 'return') AND NEW.actor_id = m.author_id THEN
        RAISE EXCEPTION 'Author cannot review' USING ERRCODE = '23514';
      ELSIF NEW.action = 'approve' AND NEW.actor_id IS DISTINCT FROM m.reviewer_id THEN
        RAISE EXCEPTION 'Approval must name the recorded reviewer' USING ERRCODE = '23514';
      ELSIF NEW.action = 'correct' AND (m.author_id <> NEW.actor_id OR m.previous_revision IS NULL) THEN
        RAISE EXCEPTION 'Correction must name its author' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;

  CREATE FUNCTION illapa_media_withdrawal_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM media m WHERE m.id = NEW.media_id AND m.state = 'published'
          AND illapa_has_site_role(NEW.actor_id, m.site_id, 'publisher')) THEN
        RAISE EXCEPTION 'Current publisher of a published media required' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;

  CREATE TRIGGER illapa_media_lock BEFORE INSERT OR UPDATE OR DELETE ON media FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_media_authority BEFORE INSERT OR UPDATE ON media FOR EACH ROW EXECUTE FUNCTION illapa_media_authority();
  CREATE CONSTRAINT TRIGGER illapa_media_transition_evidence AFTER UPDATE ON media DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION illapa_media_transition_evidence();
  CREATE TRIGGER illapa_media_events_lock BEFORE INSERT ON media_events FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_media_event_authority BEFORE INSERT ON media_events FOR EACH ROW EXECUTE FUNCTION illapa_media_event_authority();
  CREATE TRIGGER illapa_media_withdrawal_authority BEFORE INSERT ON media_withdrawals FOR EACH ROW EXECUTE FUNCTION illapa_media_withdrawal_authority();
  CREATE TRIGGER retained_media_events BEFORE TRUNCATE ON media_events FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER retained_media_withdrawals BEFORE TRUNCATE ON media_withdrawals FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER retained_membership_events BEFORE TRUNCATE ON membership_events FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER retained_route_events BEFORE TRUNCATE ON route_events FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();

  -- Role matrix. Idempotent; a no-op for roles that are not provisioned. Run by the
  -- schema owner after every migration that adds tables, and after a restore.
  CREATE FUNCTION illapa_apply_privileges() RETURNS void LANGUAGE plpgsql AS $fn$
    DECLARE f regprocedure;
    BEGIN
      EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      -- Pin name resolution of every Illapa function: no pg_temp shadowing of tables.
      FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public' AND p.proname LIKE 'illapa\\_%' LOOP
        EXECUTE format('ALTER FUNCTION %s SET search_path = pg_catalog, public, pg_temp', f);
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
      END LOOP;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_readonly') THEN
        EXECUTE format('GRANT CONNECT ON DATABASE %I TO illapa_readonly', current_database());
        GRANT USAGE ON SCHEMA public TO illapa_readonly;
        GRANT SELECT ON ALL TABLES IN SCHEMA public TO illapa_readonly;
        GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO illapa_readonly;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO illapa_readonly;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO illapa_readonly;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN RETURN; END IF;
      EXECUTE format('GRANT CONNECT ON DATABASE %I TO illapa_app', current_database());
      GRANT USAGE ON SCHEMA public TO illapa_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO illapa_app;
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO illapa_app;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO illapa_app;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO illapa_app;
      REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM illapa_app;
      -- Append-only evidence and governance.
      REVOKE UPDATE, DELETE ON editorial_events, editorial_revisions, editorial_policies, policy_delegations,
        declarative_definitions, declarative_definitions_attributes, declarative_exposures,
        media_events, media_withdrawals, media_locales, route_events FROM illapa_app;
      -- Written only by owner-defined triggers.
      REVOKE INSERT, UPDATE, DELETE ON declarative_events, membership_events FROM illapa_app;
      -- State that is advanced, never removed.
      REVOKE DELETE ON editorial_resources, declarative_entries, media FROM illapa_app;
      -- The serialization row: only its counter.
      REVOKE INSERT, UPDATE, DELETE ON illapa_authority_guard FROM illapa_app;
      GRANT UPDATE (revision) ON illapa_authority_guard TO illapa_app;
      -- Schema history belongs to the migrator.
      REVOKE INSERT, UPDATE, DELETE ON payload_migrations FROM illapa_app;
      -- Helpers called from invoker-rights triggers.
      GRANT EXECUTE ON FUNCTION illapa_declarative_actor(), illapa_has_site_role(integer, integer, text),
        illapa_media_state_action(text) TO illapa_app;
    END
  $fn$;
  SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  DROP TRIGGER illapa_editorial_events_lock ON editorial_events;
  DROP TRIGGER illapa_editorial_event_authority ON editorial_events;
  DROP TRIGGER retained_editorial_events ON editorial_events;
  DROP TRIGGER illapa_editorial_revisions_lock ON editorial_revisions;
  DROP TRIGGER illapa_editorial_revision_authority ON editorial_revisions;
  DROP TRIGGER retained_editorial_revisions ON editorial_revisions;
  DROP TRIGGER illapa_editorial_resources_lock ON editorial_resources;
  DROP TRIGGER illapa_editorial_resource_authority ON editorial_resources;
  DROP TRIGGER retained_editorial_resources ON editorial_resources;
  DROP TRIGGER retained_editorial_resources_truncate ON editorial_resources;
  DROP TRIGGER illapa_media_lock ON media;
  DROP TRIGGER illapa_media_authority ON media;
  DROP TRIGGER illapa_media_transition_evidence ON media;
  DROP TRIGGER illapa_media_events_lock ON media_events;
  DROP TRIGGER illapa_media_event_authority ON media_events;
  DROP TRIGGER illapa_media_withdrawal_authority ON media_withdrawals;
  DROP TRIGGER retained_media_events ON media_events;
  DROP TRIGGER retained_media_withdrawals ON media_withdrawals;
  DROP TRIGGER retained_membership_events ON membership_events;
  DROP TRIGGER retained_route_events ON route_events;
  DROP FUNCTION illapa_apply_privileges(), illapa_editorial_event_authority(), illapa_editorial_resource_authority(),
    illapa_editorial_revision_authority(), illapa_media_authority(), illapa_media_transition_evidence(),
    illapa_media_event_authority(), illapa_media_withdrawal_authority(), illapa_media_state_action(text);
  CREATE OR REPLACE FUNCTION illapa_protect_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF OLD.role = 'administrator' AND (TG_OP = 'DELETE' OR NEW.role <> 'administrator') THEN
        IF NOT EXISTS (SELECT 1 FROM users WHERE role = 'administrator' AND id <> OLD.id
          AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)) THEN
          RAISE EXCEPTION 'The last administrator cannot be revoked' USING ERRCODE = '23514';
        END IF;
        DELETE FROM users_sessions WHERE _parent_id = OLD.id;
      END IF;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END
  $fn$;
  CREATE OR REPLACE FUNCTION illapa_governance_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = NEW.actor
          AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)
          AND (u.role = 'administrator' OR TG_TABLE_NAME = 'editorial_policies' AND EXISTS (
            SELECT 1 FROM editorial_policy_managers m WHERE m.user_id = u.id AND m.site_key = NEW.site_key))) THEN
        RAISE EXCEPTION 'Current governance authority required' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;
  DROP FUNCTION illapa_has_site_role(integer, integer, text);
  ALTER FUNCTION illapa_declarative_entry_audit() SECURITY INVOKER;
  ALTER FUNCTION illapa_declarative_definition_seal() SECURITY INVOKER;
  ALTER FUNCTION illapa_membership_audit() SECURITY INVOKER;
  `)
}
