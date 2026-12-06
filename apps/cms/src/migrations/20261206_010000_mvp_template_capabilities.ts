import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

/** MVP integration · TER-45 × TER-46/47.
 *
 * Global template authority comes from the capability catalog instead of the
 * system role. `illapa_is_template_authority` (the single decision point of the
 * TER-46 evidence guard) now means "holds a global template capability", and a
 * new guard narrows the review and publication decisions to `templates.publish`:
 *
 * - create, edit, restore, derive, promote, submit → templates.manage
 * - approve, reject, return, publish (and the publication row) → templates.publish
 *
 * The global administrator keeps both through `illapa_global_capabilities`. A
 * site capability never qualifies: only global grants and the system role feed
 * that function. The application applies the same mapping
 * (`editorial/templateAuthority.ts`); `test/mvp-integration.test.mjs` keeps
 * both lists equal.
 *
 * Runtime privileges: the TER-46/47 migrations revoked UPDATE/DELETE on the
 * template evidence after calling `illapa_apply_privileges()`, so a later call
 * re-granted them. The wrapper below makes the revocation part of the function. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE OR REPLACE FUNCTION illapa_is_template_authority(p_user integer) RETURNS boolean LANGUAGE sql STABLE AS $fn$
    SELECT illapa_has_global_capability(p_user, 'templates.manage') OR illapa_has_global_capability(p_user, 'templates.publish')
  $fn$;

  CREATE FUNCTION illapa_template_capability_for(p_action text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
    SELECT CASE WHEN p_action IN ('approve', 'reject', 'return', 'publish') THEN 'templates.publish'
      WHEN p_action IN ('create', 'edit', 'restore', 'derive', 'promote', 'submit') THEN 'templates.manage' END
  $fn$;

  -- SECURITY DEFINER: the runtime role has no EXECUTE on the helper functions;
  -- illapa_apply_privileges() pins the search_path of every illapa_* function.
  CREATE FUNCTION illapa_template_capability_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE v_actor integer; v_capability text;
    BEGIN
      IF TG_TABLE_NAME = 'template_events' THEN
        v_actor := NEW.actor_id; v_capability := illapa_template_capability_for(NEW.action);
      ELSIF TG_TABLE_NAME = 'template_publications' THEN
        v_actor := NEW.publisher_id; v_capability := 'templates.publish';
        IF NEW.mode = 'direct' AND NOT illapa_is_administrator(NEW.publisher_id) THEN
          RAISE EXCEPTION 'Direct template publication is reserved to the global administrator' USING ERRCODE = '42501';
        END IF;
        IF NEW.approver_id IS NOT NULL AND NOT illapa_has_global_capability(NEW.approver_id, 'templates.publish') THEN
          RAISE EXCEPTION 'The approver of a template publication needs templates.publish' USING ERRCODE = '42501';
        END IF;
      ELSE
        RAISE EXCEPTION 'No template capability contract for %', TG_TABLE_NAME USING ERRCODE = '42501';
      END IF;
      IF v_capability IS NULL OR NOT illapa_has_global_capability(v_actor, v_capability) THEN
        RAISE EXCEPTION 'Global capability % required', coalesce(v_capability, '(unknown action)') USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END
  $fn$;
  CREATE TRIGGER illapa_template_capability BEFORE INSERT ON template_events FOR EACH ROW EXECUTE FUNCTION illapa_template_capability_guard();
  CREATE TRIGGER illapa_template_capability BEFORE INSERT ON template_publications FOR EACH ROW EXECUTE FUNCTION illapa_template_capability_guard();

  ALTER FUNCTION illapa_apply_privileges() RENAME TO illapa_apply_base_privileges_ter46;
  CREATE FUNCTION illapa_apply_privileges() RETURNS void LANGUAGE plpgsql AS $fn$
    BEGIN
      PERFORM illapa_apply_base_privileges_ter46();
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN RETURN; END IF;
      REVOKE UPDATE, DELETE ON template_revisions, template_events, template_publications, template_promotions FROM illapa_app;
      REVOKE DELETE ON template_resources FROM illapa_app;
      EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM illapa_app', pg_get_serial_sequence('template_events', 'id'));
    END
  $fn$;
  SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  DROP FUNCTION illapa_apply_privileges();
  ALTER FUNCTION illapa_apply_base_privileges_ter46() RENAME TO illapa_apply_privileges;
  DROP TRIGGER illapa_template_capability ON template_events;
  DROP TRIGGER illapa_template_capability ON template_publications;
  DROP FUNCTION illapa_template_capability_guard(), illapa_template_capability_for(text);
  CREATE OR REPLACE FUNCTION illapa_is_template_authority(p_user integer) RETURNS boolean LANGUAGE sql STABLE AS $fn$
    SELECT EXISTS (SELECT 1 FROM users WHERE id = p_user AND role = 'administrator'
      AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP))
  $fn$;
  SELECT illapa_apply_privileges();
  DO $grants$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN
      REVOKE UPDATE, DELETE ON template_revisions, template_events, template_publications, template_promotions FROM illapa_app;
      REVOKE DELETE ON template_resources FROM illapa_app;
    END IF;
  END $grants$;
  `)
}
