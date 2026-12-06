/** TER-47 · Promotion of a local component to a global template slot.
 *
 * One row per (template, source page, source instance): the idempotency key of
 * the operation and its audit. The slot it names lives in an attested template
 * revision and carries the provenance { page, instance }; when a publication
 * contains it, the source page's own instance fills it at read time (no copy,
 * no rewrite of approved revisions). Same guard as the TER-46 evidence
 * (`illapa_template_evidence_guard`, branch template_promotions): current global
 * template authority, slot present in that revision with that provenance, page
 * of the named site, and the application attestation. Append-only.
 *
 * Additive, push:false. down only on an attested disposable database.
 */
import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE template_promotions (
    id serial PRIMARY KEY,
    template_id integer NOT NULL REFERENCES templates(id) ON DELETE RESTRICT,
    slot_id text NOT NULL CHECK (slot_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
    slot jsonb NOT NULL CHECK (slot->>'slotId' = slot_id),
    source_page text NOT NULL,
    source_site integer NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
    source_instance text NOT NULL CHECK (source_instance ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
    source_version text NOT NULL,
    revision integer NOT NULL,
    prepared_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    prepared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (template_id, source_page, source_instance),
    UNIQUE (template_id, slot_id),
    FOREIGN KEY (template_id, revision) REFERENCES template_revisions(template_id, revision)
  );
  CREATE TRIGGER immutable_template_promotions BEFORE UPDATE OR DELETE ON template_promotions FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER illapa_template_promotions_lock BEFORE INSERT ON template_promotions FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER zz_illapa_template_attestation BEFORE INSERT ON template_promotions FOR EACH ROW EXECUTE FUNCTION illapa_template_evidence_guard();
  SELECT illapa_apply_privileges();
  DO $grants$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN
      REVOKE UPDATE, DELETE ON template_promotions FROM illapa_app;
      REVOKE UPDATE, DELETE ON template_revisions, template_events, template_publications FROM illapa_app;
      REVOKE DELETE ON template_resources FROM illapa_app;
    END IF;
  END $grants$;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`DROP TABLE template_promotions;`)
}
