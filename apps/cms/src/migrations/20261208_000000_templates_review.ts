import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

/** R2-4 · `templates.review`, separate from `templates.publish`.
 *
 * Reviewing a template revision (approve, reject, return) and deciding when an
 * approved revision propagates to every site are different functions, as they
 * are for pages (pages.approve / pages.publish): an organization may want a
 * reviewer who cannot publish, or a publisher who does not review. Additive:
 *
 * - the catalog gains `templates.review` (global);
 * - every role that held `templates.publish` also receives `templates.review`,
 *   so nobody loses an ability they had (an audit event records the change);
 * - `illapa_template_capability_for` maps approve/reject/return to
 *   templates.review; the publication row still needs templates.publish and its
 *   approver now needs templates.review (revocation of the reviewer);
 * - `illapa_is_template_authority` (the evidence guard's single decision point)
 *   accepts any of the three.
 *
 * The application uses the same lists (editorial/templateAuthority.ts);
 * test/mvp-integration.test.mjs compares them. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  INSERT INTO authorization_capability_catalog (capability, scope) VALUES ('templates.review', 'global');

  ALTER TABLE authorization_roles DISABLE TRIGGER illapa_role_write;
  UPDATE authorization_roles SET capabilities = capabilities || '["templates.review"]'::jsonb, updated_at = now()
    WHERE capabilities ? 'templates.publish' AND NOT capabilities ? 'templates.review';
  ALTER TABLE authorization_roles ENABLE TRIGGER illapa_role_write;

  CREATE OR REPLACE FUNCTION illapa_is_template_authority(p_user integer) RETURNS boolean LANGUAGE sql STABLE AS $fn$
    SELECT illapa_has_global_capability(p_user, 'templates.manage') OR illapa_has_global_capability(p_user, 'templates.review')
      OR illapa_has_global_capability(p_user, 'templates.publish')
  $fn$;

  CREATE OR REPLACE FUNCTION illapa_template_capability_for(p_action text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
    SELECT CASE WHEN p_action IN ('approve', 'reject', 'return') THEN 'templates.review'
      WHEN p_action IN ('publish') THEN 'templates.publish'
      WHEN p_action IN ('create', 'edit', 'restore', 'derive', 'promote', 'submit') THEN 'templates.manage' END
  $fn$;

  CREATE OR REPLACE FUNCTION illapa_template_capability_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE v_actor integer; v_capability text;
    BEGIN
      IF TG_TABLE_NAME = 'template_events' THEN
        v_actor := NEW.actor_id; v_capability := illapa_template_capability_for(NEW.action);
      ELSIF TG_TABLE_NAME = 'template_publications' THEN
        v_actor := NEW.publisher_id; v_capability := 'templates.publish';
        IF NEW.mode = 'direct' AND NOT illapa_is_administrator(NEW.publisher_id) THEN
          RAISE EXCEPTION 'Direct template publication is reserved to the global administrator' USING ERRCODE = '42501';
        END IF;
        IF NEW.approver_id IS NOT NULL AND NOT illapa_has_global_capability(NEW.approver_id, 'templates.review') THEN
          RAISE EXCEPTION 'The approver of a template publication needs templates.review' USING ERRCODE = '42501';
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
  SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  CREATE OR REPLACE FUNCTION illapa_template_capability_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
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
  CREATE OR REPLACE FUNCTION illapa_template_capability_for(p_action text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
    SELECT CASE WHEN p_action IN ('approve', 'reject', 'return', 'publish') THEN 'templates.publish'
      WHEN p_action IN ('create', 'edit', 'restore', 'derive', 'promote', 'submit') THEN 'templates.manage' END
  $fn$;
  CREATE OR REPLACE FUNCTION illapa_is_template_authority(p_user integer) RETURNS boolean LANGUAGE sql STABLE AS $fn$
    SELECT illapa_has_global_capability(p_user, 'templates.manage') OR illapa_has_global_capability(p_user, 'templates.publish')
  $fn$;
  ALTER TABLE authorization_roles DISABLE TRIGGER illapa_role_write;
  UPDATE authorization_roles SET capabilities = capabilities - 'templates.review', updated_at = now() WHERE capabilities ? 'templates.review';
  ALTER TABLE authorization_roles ENABLE TRIGGER illapa_role_write;
  DELETE FROM authorization_capability_catalog WHERE capability = 'templates.review';
  SELECT illapa_apply_privileges();
  `)
}
