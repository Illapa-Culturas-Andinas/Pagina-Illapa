import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

// Both definitions preserve the previous signature contract on rollback.
function guards(configured: boolean) {
  return sql`
  CREATE OR REPLACE FUNCTION illapa_editorial_revision_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
    ${configured ? sql`
      IF NOT illapa_can_editorial(NEW.author_id, NEW.site_id, NEW.collection,
          CASE WHEN EXISTS (SELECT 1 FROM editorial_resources WHERE collection = NEW.collection AND document_id = NEW.document_id)
            THEN 'edit' ELSE 'create' END) THEN
    ` : sql`
      IF NOT illapa_has_site_role(NEW.author_id, NEW.site_id, 'editor') THEN
    `}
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

  CREATE OR REPLACE FUNCTION illapa_editorial_event_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    DECLARE
      res editorial_resources; rev editorial_revisions; pol editorial_policies;
      v_site_key text; v_status text; needed text; last_action text; round_id bigint; round_policy integer;
    ${configured ? sql`
      approvers integer[]; required integer; direct_policy integer; profile text; declarative boolean := NEW.collection = 'declarative-entries';
    ` : sql`
      approvers integer[]; required integer; declarative boolean := NEW.collection = 'declarative-entries';
    `}
    BEGIN
      SELECT * INTO res FROM editorial_resources WHERE collection = NEW.collection AND document_id = NEW.document_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Editorial resource required' USING ERRCODE = '23514'; END IF;
      SELECT * INTO rev FROM editorial_revisions WHERE collection = NEW.collection AND document_id = NEW.document_id AND version_id = NEW.version_id;
      IF NOT FOUND OR rev.site_id <> res.site_id THEN RAISE EXCEPTION 'Same-site revision evidence required' USING ERRCODE = '23514'; END IF;
    ${configured ? sql`
      IF NEW.action = 'publish' THEN NEW.publication_mode := COALESCE(NEW.publication_mode, 'reviewed'); END IF;
      needed := CASE WHEN NEW.publication_mode = 'direct' THEN 'publish-direct' ELSE NEW.action END;
      IF NOT illapa_can_editorial(NEW.actor_id, res.site_id, NEW.collection, needed) THEN
    ` : sql`
      needed := CASE WHEN NEW.action IN ('approve', 'reject') THEN 'reviewer'
        WHEN NEW.action IN ('publish', 'withdraw', 'archive') THEN 'publisher' ELSE 'editor' END;
      IF NOT illapa_has_site_role(NEW.actor_id, res.site_id, needed) THEN
    `}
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
    ${configured ? sql`
      IF NEW.action <> 'submit' AND NEW.publication_mode IS DISTINCT FROM 'direct' AND NEW.policy_id IS NOT NULL THEN
    ` : sql`
      IF NEW.action <> 'submit' AND NEW.policy_id IS NOT NULL THEN
    `}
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
    ${configured ? sql`
            AND NOT illapa_has_site_capability(NEW.actor_id, res.site_id, illapa_extra_review_capability(pol.extra_reviewer_role::text)) THEN
    ` : sql`
            AND NOT illapa_has_site_role(NEW.actor_id, res.site_id, pol.extra_reviewer_role::text) THEN
    `}
          RAISE EXCEPTION 'Policy role required' USING ERRCODE = '23514';
        END IF;
      ELSIF NEW.action = 'return' THEN
        IF last_action IS NULL OR last_action NOT IN ('submit', 'approve', 'reject') THEN
          RAISE EXCEPTION 'Review state required' USING ERRCODE = '23514';
        END IF;
    ${configured ? sql`
      ELSIF NEW.action = 'publish' AND NEW.publication_mode = 'direct' THEN
        IF declarative OR last_action IS NULL OR last_action NOT IN ('create', 'edit', 'return', 'reject') THEN
          RAISE EXCEPTION 'Direct publication requires a current draft' USING ERRCODE = '23514';
        END IF;
        IF NOT illapa_is_administrator(NEW.actor_id) THEN
          IF NEW.collection <> 'pages' THEN RAISE EXCEPTION 'Direct publication denied' USING ERRCODE = '42501'; END IF;
          SELECT version_page_kind::text INTO profile FROM _pages_v
            WHERE id::text = NEW.version_id AND parent_id::text = NEW.document_id AND version_site_id = res.site_id;
          direct_policy := illapa_direct_policy(res.site_id, NEW.collection, profile);
          IF direct_policy IS NULL OR direct_policy IS DISTINCT FROM NEW.policy_id THEN
            RAISE EXCEPTION 'Direct publication policy required' USING ERRCODE = '42501';
          END IF;
        ELSIF NEW.policy_id IS NOT NULL THEN
          RAISE EXCEPTION 'Administrator direct publication has no policy decision' USING ERRCODE = '23514';
        END IF;
    ` : sql`

    `}
      ELSIF NEW.action = 'publish' THEN
        IF last_action IS DISTINCT FROM 'approve' OR round_id IS NULL THEN
          RAISE EXCEPTION 'Current approval required' USING ERRCODE = '23514';
        END IF;
        IF pol.review_only THEN RAISE EXCEPTION 'Policy does not allow publication' USING ERRCODE = '23514'; END IF;
        IF (SELECT count(DISTINCT a) FROM unnest(approvers) a) < required THEN
          RAISE EXCEPTION 'Reviewer quorum required' USING ERRCODE = '23514';
        END IF;
    ${configured ? sql`
        IF EXISTS (SELECT 1 FROM unnest(approvers) a WHERE a = rev.author_id OR NOT illapa_can_editorial(a, res.site_id, NEW.collection, 'approve')
            OR pol.extra_reviewer_role IS NOT NULL AND NOT illapa_has_site_capability(a, res.site_id, illapa_extra_review_capability(pol.extra_reviewer_role::text))) THEN
    ` : sql`
        IF EXISTS (SELECT 1 FROM unnest(approvers) a WHERE a = rev.author_id OR NOT illapa_has_site_role(a, res.site_id, 'reviewer')
            OR pol.extra_reviewer_role IS NOT NULL AND NOT illapa_has_site_role(a, res.site_id, pol.extra_reviewer_role::text)) THEN
    `}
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

  CREATE OR REPLACE FUNCTION illapa_media_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF TG_OP = 'INSERT' THEN
    ${configured ? sql`
        IF NEW.state IS DISTINCT FROM 'draft' OR NOT illapa_has_site_capability(NEW.author_id, NEW.site_id, 'media.manage') THEN
    ` : sql`
        IF NEW.state IS DISTINCT FROM 'draft' OR NOT illapa_has_site_role(NEW.author_id, NEW.site_id, 'editor') THEN
    `}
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
    ${configured ? sql`
        IF NEW.reviewer_id IS NULL OR NEW.reviewer_id = NEW.author_id OR NOT illapa_has_site_capability(NEW.reviewer_id, NEW.site_id, 'media.review') THEN
    ` : sql`
        IF NEW.reviewer_id IS NULL OR NEW.reviewer_id = NEW.author_id OR NOT illapa_has_site_role(NEW.reviewer_id, NEW.site_id, 'reviewer') THEN
    `}
          RAISE EXCEPTION 'Independent current reviewer required' USING ERRCODE = '23514';
        END IF;
      ELSIF NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id THEN
        RAISE EXCEPTION 'Reviewer is set only by approval' USING ERRCODE = '23514';
      END IF;
    ${configured ? sql`
      IF NEW.state = 'published' AND (NOT illapa_has_site_capability(NEW.reviewer_id, NEW.site_id, 'media.review')
    ` : sql`
      IF NEW.state = 'published' AND (NOT illapa_has_site_role(NEW.reviewer_id, NEW.site_id, 'reviewer')
    `}
          OR (SELECT status::text FROM sites WHERE id = NEW.site_id) <> 'active') THEN
        RAISE EXCEPTION 'Active site and current reviewer required' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;

  CREATE OR REPLACE FUNCTION illapa_media_event_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    DECLARE m media; needed text;
    BEGIN
      SELECT * INTO m FROM media WHERE id = NEW.media_id;
      IF NOT FOUND OR m.revision IS DISTINCT FROM NEW.revision THEN RAISE EXCEPTION 'Current media revision required' USING ERRCODE = '23514'; END IF;
    ${configured ? sql`
      needed := CASE WHEN NEW.action IN ('approve', 'return') THEN 'media.review' WHEN NEW.action IN ('publish', 'withdraw') THEN 'media.publish' ELSE 'media.manage' END;
      IF NOT illapa_has_site_capability(NEW.actor_id, m.site_id, needed) THEN RAISE EXCEPTION 'Current site role required' USING ERRCODE = '23514'; END IF;
    ` : sql`
      needed := CASE WHEN NEW.action IN ('approve', 'return') THEN 'reviewer' WHEN NEW.action IN ('publish', 'withdraw') THEN 'publisher' ELSE 'editor' END;
      IF NOT illapa_has_site_role(NEW.actor_id, m.site_id, needed) THEN RAISE EXCEPTION 'Current site role required' USING ERRCODE = '23514'; END IF;
    `}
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

  CREATE OR REPLACE FUNCTION illapa_media_withdrawal_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM media m WHERE m.id = NEW.media_id AND m.state = 'published'
    ${configured ? sql`
          AND illapa_has_site_capability(NEW.actor_id, m.site_id, 'media.publish')) THEN
    ` : sql`
          AND illapa_has_site_role(NEW.actor_id, m.site_id, 'publisher')) THEN
    `}
        RAISE EXCEPTION 'Current publisher of a published media required' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;

  CREATE OR REPLACE FUNCTION illapa_governance_authority() RETURNS trigger LANGUAGE plpgsql AS $fn$
    ${configured ? sql`
    DECLARE v_status text; v_site integer;
    ` : sql`
    DECLARE v_status text;
    `}
    BEGIN
    ${configured ? sql`
      SELECT id, status::text INTO v_site, v_status FROM sites WHERE site_id = NEW.site_key FOR SHARE;
      IF TG_TABLE_NAME = 'editorial_policies' THEN
        IF NOT illapa_has_site_capability(NEW.actor::integer, v_site, 'policies.manage') THEN
          RAISE EXCEPTION 'Current governance authority required' USING ERRCODE = '23514';
        END IF;
      ELSIF NOT illapa_is_administrator(NEW.actor::integer) OR NEW.actor = NEW.user_id THEN
    ` : sql`
      IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = NEW.actor
          AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)
          AND (u.role = 'administrator' OR TG_TABLE_NAME = 'editorial_policies' AND EXISTS (
            SELECT 1 FROM editorial_policy_managers m WHERE m.user_id = u.id AND m.site_key = NEW.site_key))) THEN
    `}
        RAISE EXCEPTION 'Current governance authority required' USING ERRCODE = '23514';
      END IF;
    ${configured ? sql`

    ` : sql`
      SELECT status::text INTO v_status FROM sites WHERE site_id = NEW.site_key FOR SHARE;
    `}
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

  CREATE OR REPLACE FUNCTION illapa_attestation_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE fields text[]; v_site integer;
    BEGIN
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NEW; END IF;
      IF TG_TABLE_NAME = 'editorial_events' THEN
        SELECT site_id INTO v_site FROM editorial_resources WHERE collection = NEW.collection AND document_id = NEW.document_id;
        fields := ARRAY[NEW.collection, NEW.document_id, NEW.version_id, NEW.actor_id::text, NEW.action::text, NEW.policy_id::text,
    ${configured ? sql`
          NEW.previous_slug::text, NEW.next_slug::text, v_site::text, NEW.publication_mode];
    ` : sql`
          NEW.previous_slug::text, NEW.next_slug::text, v_site::text];
    `}
      ELSIF TG_TABLE_NAME = 'editorial_revisions' THEN
        fields := ARRAY[NEW.collection, NEW.document_id, NEW.version_id, NEW.author_id::text, NEW.site_id::text, NEW.content_hash];
      ELSIF TG_TABLE_NAME = 'route_events' THEN
        fields := ARRAY[NEW.site_id::text, NEW.collection, NEW.document_id, NEW.version_id, NEW.old_pathname, NEW.pathname,
    ${configured ? sql`
          NEW.actor_id::text, NEW.reviewer_id::text, NEW.reason, NEW.decision, NEW.note, NEW.publication_mode, NEW.content_hash];
    ` : sql`
          NEW.actor_id::text, NEW.reviewer_id::text, NEW.reason, NEW.decision, NEW.note];
    `}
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
    ${configured ? sql`
        IF fields[2] IS NOT NULL AND NOT illapa_has_global_capability(fields[2]::integer, 'sites.manage') THEN
    ` : sql`
        IF fields[2] IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id::text = fields[2] AND role = 'administrator'
            AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)) THEN
    `}
          RAISE EXCEPTION 'Current administrator required' USING ERRCODE = '23514';
        END IF;
      ELSE
        RAISE EXCEPTION 'No attestation contract for %', TG_TABLE_NAME USING ERRCODE = '42501';
      END IF;
      PERFORM illapa_verify_attestation(TG_TABLE_NAME, fields);
      RETURN NEW;
    END
  $fn$;

  CREATE OR REPLACE FUNCTION illapa_route_event_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    BEGIN
      IF NOT pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER')
          AND NOT illapa_attested_publication(NEW.collection, NEW.document_id, NEW.version_id, NEW.site_id::text) THEN
        RAISE EXCEPTION 'Route publication requires the attested editorial publication' USING ERRCODE = '42501';
      END IF;
    ${configured ? sql`
      IF NOT pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER')
          AND NOT EXISTS (SELECT 1 FROM editorial_events e JOIN editorial_revisions r
            USING (collection, document_id, version_id)
            WHERE e.collection = NEW.collection AND e.document_id = NEW.document_id AND e.version_id = NEW.version_id
              AND e.xmin = NEW.xmin AND e.action = 'publish' AND e.actor_id = NEW.actor_id
              AND e.publication_mode = NEW.publication_mode AND r.site_id = NEW.site_id AND r.content_hash = NEW.content_hash
              AND (NEW.publication_mode = 'direct' OR NEW.reviewer_id = (SELECT a.actor_id FROM editorial_events a
                WHERE a.collection = e.collection AND a.document_id = e.document_id AND a.version_id = e.version_id
                  AND a.id < e.id ORDER BY a.id DESC LIMIT 1))) THEN
        RAISE EXCEPTION 'Route publication evidence must match the exact editorial decision' USING ERRCODE = '23514';
      END IF;
    ` : sql`

    `}
      RETURN NULL;
    END
  $fn$;

  CREATE OR REPLACE FUNCTION illapa_declarative_actor() RETURNS integer LANGUAGE plpgsql ${configured ? sql`SECURITY DEFINER` : sql`SECURITY INVOKER`} AS $fn$
    DECLARE actor integer := NULLIF(current_setting('illapa.declarative_actor', true), '')::integer;
    BEGIN
      IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM users WHERE id = actor
          AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)) THEN
        RAISE EXCEPTION 'Current declarative actor required' USING ERRCODE = '23514';
      END IF;
      ${configured ? sql`
      IF NOT pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = 'declarative_entries'::regclass), 'MEMBER')
          AND illapa_authorization_actor() IS DISTINCT FROM actor THEN
        RAISE EXCEPTION 'Application actor attestation required' USING ERRCODE = '42501';
      END IF;
      ` : sql``}
      RETURN actor;
    END
  $fn$;

  CREATE OR REPLACE FUNCTION illapa_declarative_entry_write() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE actor integer; target declarative_definitions; previous declarative_definitions;
    BEGIN
      actor := illapa_declarative_actor();
    ${configured ? sql`
      IF NOT illapa_has_site_capability(actor, NEW.site_id, CASE WHEN TG_OP = 'INSERT' THEN 'pages.create' ELSE 'pages.update' END) THEN
    ` : sql`
      IF NOT EXISTS (SELECT 1 FROM site_memberships
          WHERE user_id = actor AND site_id = NEW.site_id AND role = 'editor') THEN
    `}
        RAISE EXCEPTION 'Current site editor required' USING ERRCODE = '23514';
      END IF;
      PERFORM 1 FROM sites WHERE id = NEW.site_id AND status <> 'archived' FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Writable site required' USING ERRCODE = '23514'; END IF;
      IF TG_OP = 'INSERT' THEN
        IF NEW.revision <> 1 THEN RAISE EXCEPTION 'Initial revision required' USING ERRCODE = '23514'; END IF;
      ELSIF NEW.id <> OLD.id OR NEW.site_id <> OLD.site_id OR NEW.revision <> OLD.revision + 1 THEN
        RAISE EXCEPTION 'Stable identity and next revision required' USING ERRCODE = '23514';
      END IF;
      IF TG_OP = 'INSERT' OR NEW.definition_id IS DISTINCT FROM OLD.definition_id THEN
        SELECT * INTO target FROM declarative_definitions WHERE id = NEW.definition_id AND site_id = NEW.site_id;
        IF NOT FOUND OR EXISTS (SELECT 1 FROM declarative_definitions
            WHERE site_id = target.site_id AND key = target.key AND version > target.version) THEN
          RAISE EXCEPTION 'Latest same-site definition required' USING ERRCODE = '23514';
        END IF;
        IF TG_OP = 'UPDATE' THEN
          SELECT * INTO previous FROM declarative_definitions WHERE id = OLD.definition_id;
          IF previous.key <> target.key OR previous.version >= target.version THEN
            RAISE EXCEPTION 'Entries only move forward within their type' USING ERRCODE = '23514';
          END IF;
        END IF;
      END IF;
      RETURN NEW;
    END $$;

  CREATE OR REPLACE FUNCTION illapa_declarative_definition_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE actor integer;
    BEGIN
      actor := illapa_declarative_actor();
    ${configured ? sql`
      IF NOT illapa_has_global_capability(actor, 'declarative.manage') THEN
    ` : sql`
      IF NOT EXISTS (SELECT 1 FROM users WHERE id = actor AND role = 'administrator') THEN
    `}
        RAISE EXCEPTION 'Current administrator required' USING ERRCODE = '23514';
      END IF;
      PERFORM 1 FROM sites WHERE id = NEW.site_id AND status <> 'archived' FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Writable site required' USING ERRCODE = '23514'; END IF;
      IF NEW.version <> (SELECT COALESCE(max(version), 0) + 1 FROM declarative_definitions
          WHERE site_id = NEW.site_id AND key = NEW.key) THEN
        RAISE EXCEPTION 'Next definition version required' USING ERRCODE = '23514';
      END IF;
      NEW.created_by := actor;
      RETURN NEW;
    END $$;

  CREATE OR REPLACE FUNCTION illapa_declarative_exposure_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE actor integer; target declarative_definitions; v_site_key text; v_status text;
    BEGIN
      actor := illapa_declarative_actor();
      IF NEW.actor_id IS DISTINCT FROM actor THEN
        RAISE EXCEPTION 'Attested actor must record the decision' USING ERRCODE = '23514';
      END IF;
      SELECT * INTO target FROM declarative_definitions WHERE id = NEW.definition_id;
      IF NOT FOUND OR target.site_id <> NEW.site_id THEN
        RAISE EXCEPTION 'Same-site definition required' USING ERRCODE = '23514';
      END IF;
      SELECT s.site_id, s.status::text INTO v_site_key, v_status FROM sites s WHERE s.id = NEW.site_id FOR SHARE;
    ${configured ? sql`
      IF NOT illapa_has_site_capability(actor, NEW.site_id, 'declarative.exposure') THEN
    ` : sql`
      IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = actor AND (u.role = 'administrator' OR EXISTS (
          SELECT 1 FROM editorial_policy_managers m WHERE m.user_id = u.id AND m.site_key = v_site_key))) THEN
    `}
        RAISE EXCEPTION 'Current governance authority required' USING ERRCODE = '23514';
      END IF;
      IF target.created_by = actor THEN
        RAISE EXCEPTION 'Independent governance decision required' USING ERRCODE = '23514';
      END IF;
      IF NEW.decision = 'enable' AND (v_status = 'archived' OR NOT EXISTS (SELECT 1 FROM declarative_definitions_attributes a
          WHERE a._parent_id = NEW.definition_id AND a.is_public)) THEN
        RAISE EXCEPTION 'Exposure requires a writable site and a public field' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END $$;
  `
}

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    ALTER TABLE editorial_policies ADD COLUMN allow_direct boolean DEFAULT false NOT NULL;
    ALTER TABLE editorial_policies ADD COLUMN direct_profiles jsonb DEFAULT '[]'::jsonb NOT NULL,
      ADD CONSTRAINT editorial_policy_direct_profiles_check CHECK (
        jsonb_typeof(direct_profiles) = 'array'
        AND direct_profiles <@ '["generic","home","institutional","commercial-hub","library"]'::jsonb
        AND (NOT allow_direct AND direct_profiles = '[]'::jsonb OR model::text = 'pages'));

    ALTER TABLE editorial_events ADD COLUMN publication_mode text;
    ALTER TABLE editorial_events DISABLE TRIGGER immutable_editorial_events;
    UPDATE editorial_events SET publication_mode = 'reviewed' WHERE action = 'publish';
    ALTER TABLE editorial_events ENABLE TRIGGER immutable_editorial_events;
    ALTER TABLE editorial_events ADD CONSTRAINT editorial_events_publication_mode_check CHECK (
      (action = 'publish' AND publication_mode IS NOT NULL AND publication_mode IN ('reviewed', 'direct'))
      OR (action <> 'publish' AND publication_mode IS NULL));

    ALTER TABLE route_events ALTER COLUMN reviewer_id DROP NOT NULL,
      ADD COLUMN publication_mode text DEFAULT 'reviewed' NOT NULL,
      ADD COLUMN content_hash text,
      ADD CONSTRAINT route_events_publication_mode_check CHECK (
        (publication_mode = 'reviewed' AND reviewer_id IS NOT NULL) OR
        (publication_mode = 'direct' AND reviewer_id IS NULL AND content_hash IS NOT NULL)),
      ADD CONSTRAINT route_events_content_hash_check CHECK (content_hash ~ '^[a-f0-9]{64}$');
    ALTER TABLE route_events DISABLE TRIGGER immutable_route_events;
    UPDATE route_events e SET content_hash = r.content_hash FROM editorial_revisions r
      WHERE r.collection = e.collection AND r.document_id = e.document_id AND r.version_id = e.version_id AND r.site_id = e.site_id;
    ALTER TABLE route_events ENABLE TRIGGER immutable_route_events;

    CREATE FUNCTION illapa_can_editorial(actor integer, site integer, collection text, action text) RETURNS boolean
    LANGUAGE sql STABLE AS $fn$
      SELECT illapa_has_site_capability(actor, site, CASE action
        WHEN 'read' THEN 'pages.read'
        WHEN 'create' THEN 'pages.create'
        WHEN 'edit' THEN 'pages.update'
        WHEN 'return' THEN 'pages.update'
        WHEN 'submit' THEN 'pages.submit'
        WHEN 'approve' THEN 'pages.approve'
        WHEN 'reject' THEN 'pages.review'
        WHEN 'publish' THEN 'pages.publish'
        WHEN 'publish-direct' THEN 'pages.publish.direct'
        WHEN 'archive' THEN 'pages.publish'
        WHEN 'withdraw' THEN 'pages.publish'
      END) OR action IN ('read', 'create', 'edit', 'submit', 'return', 'approve', 'reject', 'publish')
        AND illapa_has_site_capability(actor, site, CASE
          WHEN collection IN ('categories','tags') THEN 'categories.manage'
          WHEN collection = 'site-settings' THEN 'settings.manage' END)
    $fn$;

    CREATE FUNCTION illapa_extra_review_capability(legacy_role text) RETURNS text
    LANGUAGE sql IMMUTABLE AS $fn$
      SELECT CASE legacy_role WHEN 'editor' THEN 'pages.update' WHEN 'publisher' THEN 'pages.publish' END
    $fn$;

    CREATE FUNCTION illapa_direct_policy(site integer, collection text, profile text) RETURNS integer
    LANGUAGE sql STABLE AS $fn$
      SELECT CASE WHEN p.allow_direct AND NOT p.review_only AND profile IS NOT NULL
        AND (p.direct_profiles = '[]'::jsonb OR p.direct_profiles ? profile) THEN p.id END
      FROM editorial_policies p JOIN sites s ON s.site_id = p.site_key
      WHERE s.id = site AND p.model::text = collection ORDER BY p.revision DESC LIMIT 1
    $fn$;
  `)
  await db.execute(guards(true))
  await db.execute(sql`SELECT illapa_apply_privileges()`)
}

export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`
    DO $fn$ BEGIN
      IF EXISTS (SELECT 1 FROM editorial_events WHERE publication_mode = 'direct')
        OR EXISTS (SELECT 1 FROM route_events WHERE publication_mode = 'direct') THEN
        RAISE EXCEPTION 'Use a pre-migration backup to restore publications created with direct evidence';
      END IF;
    END $fn$;
  `)
  await db.execute(guards(false))
  await db.execute(sql`
    ALTER TABLE route_events DROP COLUMN content_hash, DROP COLUMN publication_mode, ALTER COLUMN reviewer_id SET NOT NULL;
    ALTER TABLE editorial_events DROP COLUMN publication_mode;
    ALTER TABLE editorial_policies DROP COLUMN direct_profiles, DROP COLUMN allow_direct;
    DROP FUNCTION illapa_can_editorial(integer, integer, text, text), illapa_direct_policy(integer, text, text),
      illapa_extra_review_capability(text);
    SELECT illapa_apply_privileges();
  `)
}
