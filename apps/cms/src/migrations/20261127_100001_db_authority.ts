/** TER-34/42/44 · Database authority for the runtime role.
 *
 * The CMS runs with one PostgreSQL role for every person, so the database cannot
 * authenticate people. What it can do, and this migration adds, is refuse rows
 * that are inconsistent with the governance data it already holds: every
 * editorial event, revision, resource pointer and media transition must name a
 * current member with the right role on the right site, follow the state machine,
 * respect author/reviewer separation and the TER-44 policy fixed at submission.
 * Together with the role separation (`illapa_apply_privileges`, provisioning in
 * infrastructure/database/roles.sql) a stolen runtime credential cannot disable
 * these checks.
 *
 * Coherent rows are not enough: whoever holds the runtime credential could name
 * real members. Every decision that makes something public, or that a later
 * publication relies on, therefore carries an application attestation: an
 * HMAC-SHA256, made by the CMS process with ILLAPA_ATTESTATION_KEY, over an
 * unambiguous encoding of the row (actor, site, document, revision, action,
 * policy...), the database instance and the current transaction. A trigger
 * verifies it with the copy of the key held in `illapa_vault`, which only the
 * schema owner can read and backups exclude. Each attestation is single use
 * (`illapa_attestations`). Public route claims and their publication order are
 * derived inside the database from those attested decisions. Sessions of the
 * schema owner (migrations, restores, fixtures) are outside the trust boundary
 * and are not asked for attestations. See docs/security/DATABASE_ROLES.md.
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

  -- Last recoverable administrator: an administrator whose lock, if any, ends
  -- within the authentication lockout window (Payload lockTime is 10 minutes; see
  -- Users.ts), including one that is locked right now. The last one cannot be
  -- deleted, demoted, or locked beyond that window; an existing lock can be kept
  -- or shortened but never extended. The lockout itself still applies to it.
  CREATE OR REPLACE FUNCTION illapa_protect_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    DECLARE window_end timestamptz := CURRENT_TIMESTAMP + interval '15 minutes'; recoverable boolean; stays boolean;
    BEGIN
      recoverable := OLD.role = 'administrator' AND (OLD.lock_until IS NULL OR OLD.lock_until <= window_end);
      -- COALESCE: a NULL comparison must never read as "stays recoverable".
      stays := COALESCE(TG_OP = 'UPDATE' AND NEW.role = 'administrator' AND (NEW.lock_until IS NULL
        OR NEW.lock_until <= CURRENT_TIMESTAMP OR NEW.lock_until <= COALESCE(OLD.lock_until, '-infinity')
        OR (OLD.lock_until IS NULL OR OLD.lock_until <= CURRENT_TIMESTAMP) AND NEW.lock_until <= window_end), false);
      IF recoverable AND NOT stays AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'administrator' AND id <> OLD.id
          AND (lock_until IS NULL OR lock_until <= window_end)) THEN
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

  -- ---------------------------------------------------------------------------
  -- Order of decisions. Readers take the latest decision by id, so the database
  -- assigns it after the statement acquired the authority guard: concurrent
  -- writers commit in id order and a writer cannot choose its place. Runtime
  -- sessions always get the next value; the schema owner (restores) may keep one.
  CREATE FUNCTION illapa_event_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    BEGIN
      IF NEW.id IS NULL OR NOT pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
        NEW.id := nextval(pg_get_serial_sequence(format('%I.%I', TG_TABLE_SCHEMA, TG_TABLE_NAME), 'id'));
      END IF;
      RETURN NEW;
    END
  $fn$;
  ALTER TABLE editorial_events ALTER COLUMN id DROP DEFAULT;
  ALTER TABLE route_events ALTER COLUMN id DROP DEFAULT;
  ALTER TABLE media_events ALTER COLUMN id DROP DEFAULT;
  ALTER TABLE declarative_exposures ALTER COLUMN id DROP DEFAULT;
  CREATE TRIGGER illapa_route_events_lock BEFORE INSERT ON route_events FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_media_withdrawals_lock BEFORE INSERT ON media_withdrawals FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_event_order BEFORE INSERT ON editorial_events FOR EACH ROW EXECUTE FUNCTION illapa_event_order();
  CREATE TRIGGER illapa_event_order BEFORE INSERT ON route_events FOR EACH ROW EXECUTE FUNCTION illapa_event_order();
  CREATE TRIGGER illapa_event_order BEFORE INSERT ON media_events FOR EACH ROW EXECUTE FUNCTION illapa_event_order();
  CREATE TRIGGER illapa_event_order BEFORE INSERT ON declarative_exposures FOR EACH ROW EXECUTE FUNCTION illapa_event_order();

  -- ---------------------------------------------------------------------------
  -- Application attestation. The key lives in illapa_vault, a schema only its
  -- owner can use, excluded from backups (tools/ops/backup.mjs). The instance
  -- nonce is regenerated whenever the vault is recreated (fresh install, restore
  -- from a backup, migrate:down/up), so an attestation made for one database
  -- generation is useless in another even when transaction ids repeat.
  CREATE FUNCTION illapa_ensure_vault() RETURNS void LANGUAGE plpgsql AS $fn$
    BEGIN
      CREATE SCHEMA IF NOT EXISTS illapa_vault;
      REVOKE ALL ON SCHEMA illapa_vault FROM PUBLIC;
      CREATE TABLE IF NOT EXISTS illapa_vault.attestation_keys (
        key_id text PRIMARY KEY CHECK (key_id ~ '^[A-Za-z0-9_-]{1,32}$'),
        secret bytea NOT NULL CHECK (octet_length(secret) BETWEEN 32 AND 64),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        retired_at timestamptz);
      CREATE TABLE IF NOT EXISTS illapa_vault.instance (
        singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
        nonce text NOT NULL DEFAULT gen_random_uuid()::text);
      INSERT INTO illapa_vault.instance DEFAULT VALUES ON CONFLICT DO NOTHING;
      REVOKE ALL ON ALL TABLES IN SCHEMA illapa_vault FROM PUBLIC;
    END
  $fn$;
  SELECT illapa_ensure_vault();

  -- Owner-only provisioning (scripts/attestation-key.ts, runbook). A key id is
  -- bound to one secret; rotation installs a new id and retires the old one.
  CREATE FUNCTION illapa_install_attestation_key(p_key_id text, p_secret_hex text) RETURNS void LANGUAGE plpgsql AS $fn$
    BEGIN
      PERFORM illapa_ensure_vault();
      IF p_key_id IS NULL OR p_key_id !~ '^[A-Za-z0-9_-]{1,32}$' OR p_secret_hex IS NULL OR p_secret_hex !~ '^([0-9a-fA-F]{2}){32,64}$' THEN
        RAISE EXCEPTION 'Attestation key id or secret malformed' USING ERRCODE = '22023';
      END IF;
      INSERT INTO illapa_vault.attestation_keys AS k (key_id, secret) VALUES (p_key_id, decode(p_secret_hex, 'hex'))
        ON CONFLICT (key_id) DO UPDATE SET retired_at = NULL WHERE k.secret = EXCLUDED.secret;
      IF NOT FOUND THEN RAISE EXCEPTION 'Attestation key id already bound to another secret' USING ERRCODE = '23505'; END IF;
    END
  $fn$;
  CREATE FUNCTION illapa_retire_attestation_key(p_key_id text) RETURNS void LANGUAGE plpgsql AS $fn$
    BEGIN
      UPDATE illapa_vault.attestation_keys SET retired_at = clock_timestamp() WHERE key_id = p_key_id AND retired_at IS NULL;
      IF NOT FOUND THEN RAISE EXCEPTION 'No active attestation key with that id' USING ERRCODE = '22023'; END IF;
    END
  $fn$;

  -- HMAC-SHA256 (RFC 2104) on PostgreSQL 17 core sha256(); no extension needed.
  CREATE FUNCTION illapa_hmac_sha256(p_key bytea, p_message bytea) RETURNS bytea LANGUAGE plpgsql IMMUTABLE STRICT AS $fn$
    DECLARE k bytea := CASE WHEN octet_length(p_key) > 64 THEN sha256(p_key) ELSE p_key END; inner_pad bytea; outer_pad bytea;
    BEGIN
      k := k || decode(repeat('00', 64 - octet_length(k)), 'hex');
      inner_pad := k; outer_pad := k;
      FOR i IN 0..63 LOOP
        inner_pad := set_byte(inner_pad, i, get_byte(k, i) # 54);
        outer_pad := set_byte(outer_pad, i, get_byte(k, i) # 92);
      END LOOP;
      RETURN sha256(outer_pad || sha256(inner_pad || p_message));
    END
  $fn$;

  -- Comparison time does not depend on where the digests differ.
  CREATE FUNCTION illapa_digest_equal(a bytea, b bytea) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $fn$
    DECLARE difference integer := 0;
    BEGIN
      IF a IS NULL OR b IS NULL OR octet_length(a) <> octet_length(b) THEN RETURN false; END IF;
      FOR i IN 0..octet_length(a) - 1 LOOP difference := difference | (get_byte(a, i) # get_byte(b, i)); END LOOP;
      RETURN difference = 0;
    END
  $fn$;

  -- Unambiguous encoding, mirrored by src/operations/attestation.ts: a version
  -- tag, the item count, then per item 0x00 (NULL) or 0x01 + 4-byte big-endian
  -- UTF-8 length + bytes. Items: kind (table), instance nonce, transaction, fields.
  CREATE FUNCTION illapa_attestation_message(p_kind text, p_instance text, p_tx xid8, p_fields text[]) RETURNS bytea LANGUAGE plpgsql IMMUTABLE AS $fn$
    DECLARE message bytea := convert_to('illapa-attestation/v1', 'UTF8') || int4send(cardinality(p_fields) + 3); item text; encoded bytea;
    BEGIN
      FOREACH item IN ARRAY ARRAY[p_kind, p_instance, p_tx::text] || p_fields LOOP
        IF item IS NULL THEN
          message := message || decode('00', 'hex');
        ELSE
          encoded := convert_to(item, 'UTF8');
          message := message || decode('01', 'hex') || int4send(octet_length(encoded)) || encoded;
        END IF;
      END LOOP;
      RETURN message;
    END
  $fn$;

  -- What the application signs for: this database generation and transaction.
  CREATE FUNCTION illapa_attestation_context(OUT instance text, OUT tx text) LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    BEGIN
      SELECT nonce INTO instance FROM illapa_vault.instance;
      tx := pg_current_xact_id()::text;
    END
  $fn$;

  -- Every verified attestation, once. The digest makes reuse in the same
  -- transaction fail; the instance and transaction make reuse elsewhere fail.
  CREATE TABLE illapa_attestations (
    id bigserial PRIMARY KEY, instance text NOT NULL, tx xid8 NOT NULL, kind text NOT NULL, fields text[] NOT NULL,
    key_id text NOT NULL, digest bytea NOT NULL UNIQUE, attested_at timestamptz NOT NULL DEFAULT clock_timestamp());
  CREATE INDEX illapa_attestations_tx_idx ON illapa_attestations (tx);
  CREATE TRIGGER immutable_attestations BEFORE UPDATE OR DELETE ON illapa_attestations FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER retained_attestations BEFORE TRUNCATE ON illapa_attestations FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();

  CREATE FUNCTION illapa_verify_attestation(p_kind text, p_fields text[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE presented text := current_setting('illapa.attestation', true); v_key text; v_secret bytea; v_instance text;
      v_tx xid8 := pg_current_xact_id(); message bytea;
    BEGIN
      IF presented IS NULL OR presented !~ '^[A-Za-z0-9_-]{1,32}:[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'Application attestation required' USING ERRCODE = '42501';
      END IF;
      v_key := split_part(presented, ':', 1);
      SELECT k.secret, i.nonce INTO v_secret, v_instance FROM illapa_vault.attestation_keys k CROSS JOIN illapa_vault.instance i
        WHERE k.key_id = v_key AND k.retired_at IS NULL;
      message := illapa_attestation_message(p_kind, v_instance, v_tx, p_fields);
      IF v_secret IS NULL OR NOT illapa_digest_equal(illapa_hmac_sha256(v_secret, message), decode(split_part(presented, ':', 2), 'hex')) THEN
        RAISE EXCEPTION 'Application attestation required' USING ERRCODE = '42501';
      END IF;
      INSERT INTO illapa_attestations (instance, tx, kind, fields, key_id, digest)
        VALUES (v_instance, v_tx, p_kind, p_fields, v_key, sha256(message)) ON CONFLICT (digest) DO NOTHING;
      IF NOT FOUND THEN RAISE EXCEPTION 'Application attestation already used' USING ERRCODE = '42501'; END IF;
    END
  $fn$;

  -- Fields per decision; src/operations/attestation.ts signs the same list.
  -- Named to run after the authority triggers so incoherent rows report the
  -- precise rule and the attestation covers the final row.
  CREATE FUNCTION illapa_attestation_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE fields text[]; v_site integer;
    BEGIN
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NEW; END IF;
      IF TG_TABLE_NAME = 'editorial_events' THEN
        SELECT site_id INTO v_site FROM editorial_resources WHERE collection = NEW.collection AND document_id = NEW.document_id;
        fields := ARRAY[NEW.collection, NEW.document_id, NEW.version_id, NEW.actor_id::text, NEW.action::text, NEW.policy_id::text,
          NEW.previous_slug::text, NEW.next_slug::text, v_site::text];
      ELSIF TG_TABLE_NAME = 'editorial_revisions' THEN
        fields := ARRAY[NEW.collection, NEW.document_id, NEW.version_id, NEW.author_id::text, NEW.site_id::text, NEW.content_hash];
      ELSIF TG_TABLE_NAME = 'route_events' THEN
        fields := ARRAY[NEW.site_id::text, NEW.collection, NEW.document_id, NEW.version_id, NEW.old_pathname, NEW.pathname,
          NEW.actor_id::text, NEW.reviewer_id::text, NEW.reason, NEW.decision, NEW.note];
      ELSIF TG_TABLE_NAME = 'media_events' THEN
        SELECT site_id INTO v_site FROM media WHERE id = NEW.media_id;
        fields := ARRAY[NEW.media_id::text, NEW.revision::text, NEW.action::text, NEW.actor_id::text, v_site::text];
      ELSIF TG_TABLE_NAME = 'media_withdrawals' THEN
        SELECT site_id INTO v_site FROM media WHERE id = NEW.media_id;
        fields := ARRAY[NEW.media_id::text, NEW.actor_id::text, NEW.reason, v_site::text];
      ELSIF TG_TABLE_NAME = 'declarative_exposures' THEN
        fields := ARRAY[NEW.definition_id::text, NEW.site_id::text, NEW.actor_id::text, NEW.decision::text, NEW.reason::text];
      ELSIF TG_TABLE_NAME = 'sites' THEN
        IF TG_OP = 'UPDATE' AND NEW.site_id IS DISTINCT FROM OLD.site_id THEN
          RAISE EXCEPTION 'siteId is immutable' USING ERRCODE = '23514';
        END IF;
        -- Activation exposes everything already published on the site, and
        -- reverses an archival: it is a decision. Other site edits are not.
        -- Payload writes updates as INSERT ... ON CONFLICT (id) DO UPDATE: the
        -- insert attempt of an existing row is decided by its UPDATE trigger.
        IF NEW.status::text <> 'active' OR TG_OP = 'UPDATE' AND OLD.status::text = 'active'
            OR TG_OP = 'INSERT' AND EXISTS (SELECT 1 FROM sites WHERE id = NEW.id) THEN RETURN NEW; END IF;
        fields := ARRAY[NEW.site_id::text, NULLIF(current_setting('illapa.actor', true), '')];
        IF fields[2] IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id::text = fields[2] AND role = 'administrator'
            AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)) THEN
          RAISE EXCEPTION 'Current administrator required' USING ERRCODE = '23514';
        END IF;
      ELSE
        RAISE EXCEPTION 'No attestation contract for %', TG_TABLE_NAME USING ERRCODE = '42501';
      END IF;
      PERFORM illapa_verify_attestation(TG_TABLE_NAME, fields);
      RETURN NEW;
    END
  $fn$;
  CREATE TRIGGER zz_illapa_attestation BEFORE INSERT ON editorial_events FOR EACH ROW EXECUTE FUNCTION illapa_attestation_guard();
  CREATE TRIGGER zz_illapa_attestation BEFORE INSERT ON editorial_revisions FOR EACH ROW EXECUTE FUNCTION illapa_attestation_guard();
  CREATE TRIGGER zz_illapa_attestation BEFORE INSERT ON route_events FOR EACH ROW EXECUTE FUNCTION illapa_attestation_guard();
  CREATE TRIGGER zz_illapa_attestation BEFORE INSERT ON media_events FOR EACH ROW EXECUTE FUNCTION illapa_attestation_guard();
  CREATE TRIGGER zz_illapa_attestation BEFORE INSERT ON media_withdrawals FOR EACH ROW EXECUTE FUNCTION illapa_attestation_guard();
  CREATE TRIGGER zz_illapa_attestation BEFORE INSERT ON declarative_exposures FOR EACH ROW EXECUTE FUNCTION illapa_attestation_guard();
  CREATE TRIGGER zz_illapa_attestation BEFORE INSERT OR UPDATE ON sites FOR EACH ROW EXECUTE FUNCTION illapa_attestation_guard();

  -- An attested publication of this document (and revision/site, when given) in
  -- the current transaction of this database generation.
  CREATE FUNCTION illapa_attested_publication(p_collection text, p_document text, p_version text, p_site text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
    SELECT EXISTS (SELECT 1 FROM illapa_attestations a WHERE a.tx = pg_current_xact_id()
      AND a.instance = (SELECT nonce FROM illapa_vault.instance) AND a.kind = 'editorial_events'
      AND a.fields[1] = p_collection AND a.fields[2] = p_document AND a.fields[5] = 'publish'
      AND (p_version IS NULL OR a.fields[3] = p_version) AND (p_site IS NULL OR a.fields[9] = p_site))
  $fn$;

  -- Public routes. A route event is the attested publication of one revision at
  -- one pathname and must travel with the attested editorial publication of the
  -- same site, document and revision (checked at commit). The published claim
  -- the public reads is derived from it here, never written by the runtime role.
  CREATE FUNCTION illapa_route_event_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    BEGIN
      IF NOT pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER')
          AND NOT illapa_attested_publication(NEW.collection, NEW.document_id, NEW.version_id, NEW.site_id::text) THEN
        RAISE EXCEPTION 'Route publication requires the attested editorial publication' USING ERRCODE = '42501';
      END IF;
      RETURN NULL;
    END
  $fn$;
  CREATE FUNCTION illapa_route_publication() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM route_claims WHERE site_id = NEW.site_id AND pathname = NEW.pathname
          AND collection = NEW.collection AND document_id = NEW.document_id) THEN
        -- Owner sessions (fixtures that probe the evidence constraints) may record
        -- an event without a reservation; it then publishes nothing.
        IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NULL; END IF;
        RAISE EXCEPTION 'Route reservation of the same document required' USING ERRCODE = '23514';
      END IF;
      UPDATE route_claims SET state = 'previous' WHERE site_id = NEW.site_id AND collection = NEW.collection
        AND document_id = NEW.document_id AND state = 'published' AND pathname <> NEW.pathname;
      UPDATE route_claims SET state = 'published' WHERE site_id = NEW.site_id AND pathname = NEW.pathname
        AND collection = NEW.collection AND document_id = NEW.document_id;
      RETURN NULL;
    END
  $fn$;
  -- Invoker rights on purpose: current_user is the owner only inside the
  -- derivation above (or in an owner session).
  CREATE FUNCTION illapa_route_claim_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
      END IF;
      IF TG_OP = 'INSERT' AND NEW.state = 'published' OR TG_OP = 'DELETE' AND OLD.state = 'published'
          OR TG_OP = 'UPDATE' AND (OLD.state = 'published' OR NEW.state = 'published') AND NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION 'Published routes change only through an attested publication' USING ERRCODE = '42501';
      END IF;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END
  $fn$;
  CREATE CONSTRAINT TRIGGER illapa_route_event_decision AFTER INSERT ON route_events DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION illapa_route_event_decision();
  CREATE TRIGGER illapa_route_publication AFTER INSERT ON route_events FOR EACH ROW EXECUTE FUNCTION illapa_route_publication();
  CREATE TRIGGER illapa_route_claim_guard BEFORE INSERT OR UPDATE OR DELETE ON route_claims FOR EACH ROW EXECUTE FUNCTION illapa_route_claim_guard();

  -- Published relations (related links, catalogue filters) change only in the
  -- transaction that publishes their source document.
  CREATE FUNCTION illapa_published_link_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    BEGIN
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NULL; END IF;
      IF TG_OP <> 'INSERT' AND OLD.slot = 'published' AND NOT illapa_attested_publication(OLD.collection, OLD.document_id, NULL, NULL)
          OR TG_OP <> 'DELETE' AND NEW.slot = 'published' AND NOT illapa_attested_publication(NEW.collection, NEW.document_id, NULL, NULL) THEN
        RAISE EXCEPTION 'Published relations change only with the attested publication' USING ERRCODE = '42501';
      END IF;
      RETURN NULL;
    END
  $fn$;
  CREATE CONSTRAINT TRIGGER illapa_published_link_guard AFTER INSERT OR UPDATE OR DELETE ON content_links DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION illapa_published_link_guard();

  -- Public media text: translations belong to the reviewed draft, never added later.
  CREATE FUNCTION illapa_media_locale_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF NOT pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER')
          AND NOT EXISTS (SELECT 1 FROM media WHERE id = NEW._parent_id AND state = 'draft') THEN
        RAISE EXCEPTION 'Media text is recorded with its draft' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;
  CREATE TRIGGER illapa_media_locale_authority BEFORE INSERT ON media_locales FOR EACH ROW EXECUTE FUNCTION illapa_media_locale_authority();

  -- Role matrix. Idempotent; a no-op for roles that are not provisioned. Run by the
  -- schema owner after every migration that adds tables, and after a restore.
  CREATE FUNCTION illapa_apply_privileges() RETURNS void LANGUAGE plpgsql AS $fn$
    DECLARE f regprocedure; s text;
    BEGIN
      -- A restore from a backup has no vault: recreate it empty (a new instance
      -- nonce, no key). Writes stay refused until the key is installed again.
      PERFORM illapa_ensure_vault();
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
      -- Schema history belongs to the migrator; attestations to their verifier.
      REVOKE INSERT, UPDATE, DELETE ON payload_migrations, illapa_attestations FROM illapa_app;
      -- Order keys of decisions are assigned by the database (illapa_event_order).
      FOREACH s IN ARRAY ARRAY['editorial_events', 'route_events', 'media_events', 'declarative_exposures', 'illapa_attestations'] LOOP
        EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM illapa_app', pg_get_serial_sequence(s, 'id'));
      END LOOP;
      -- Helpers called from invoker-rights triggers, and the attestation context.
      GRANT EXECUTE ON FUNCTION illapa_declarative_actor(), illapa_has_site_role(integer, integer, text),
        illapa_media_state_action(text), illapa_attestation_context() TO illapa_app;
    END
  $fn$;
  SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  DROP TRIGGER zz_illapa_attestation ON editorial_events;
  DROP TRIGGER zz_illapa_attestation ON editorial_revisions;
  DROP TRIGGER zz_illapa_attestation ON route_events;
  DROP TRIGGER zz_illapa_attestation ON media_events;
  DROP TRIGGER zz_illapa_attestation ON media_withdrawals;
  DROP TRIGGER zz_illapa_attestation ON declarative_exposures;
  DROP TRIGGER zz_illapa_attestation ON sites;
  DROP TRIGGER illapa_route_event_decision ON route_events;
  DROP TRIGGER illapa_route_publication ON route_events;
  DROP TRIGGER illapa_route_claim_guard ON route_claims;
  DROP TRIGGER illapa_published_link_guard ON content_links;
  DROP TRIGGER illapa_media_locale_authority ON media_locales;
  DROP TRIGGER illapa_route_events_lock ON route_events;
  DROP TRIGGER illapa_media_withdrawals_lock ON media_withdrawals;
  DROP TRIGGER illapa_event_order ON editorial_events;
  DROP TRIGGER illapa_event_order ON route_events;
  DROP TRIGGER illapa_event_order ON media_events;
  DROP TRIGGER illapa_event_order ON declarative_exposures;
  ALTER TABLE editorial_events ALTER COLUMN id SET DEFAULT nextval('editorial_events_id_seq'::regclass);
  ALTER TABLE route_events ALTER COLUMN id SET DEFAULT nextval('route_events_id_seq'::regclass);
  ALTER TABLE media_events ALTER COLUMN id SET DEFAULT nextval('media_events_id_seq'::regclass);
  ALTER TABLE declarative_exposures ALTER COLUMN id SET DEFAULT nextval('declarative_exposures_id_seq'::regclass);
  DROP FUNCTION illapa_attestation_guard(), illapa_verify_attestation(text, text[]), illapa_attestation_context(),
    illapa_attestation_message(text, text, xid8, text[]), illapa_digest_equal(bytea, bytea), illapa_hmac_sha256(bytea, bytea),
    illapa_attested_publication(text, text, text, text), illapa_route_event_decision(), illapa_route_publication(),
    illapa_route_claim_guard(), illapa_published_link_guard(), illapa_media_locale_authority(), illapa_event_order(),
    illapa_install_attestation_key(text, text), illapa_retire_attestation_key(text), illapa_ensure_vault();
  DROP TABLE illapa_attestations;
  DROP SCHEMA IF EXISTS illapa_vault CASCADE;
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
  -- Privileges return to the earlier contract together with the functions: the
  -- audit triggers above run as the caller again and need the caller's grants,
  -- and earlier functions are executable by default. Without this the runtime
  -- role could no longer grant memberships or write declarative records.
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO PUBLIC;
  DO $grants$
  BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO illapa_app;
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO illapa_app;
    END IF;
  END
  $grants$;
  `)
}
