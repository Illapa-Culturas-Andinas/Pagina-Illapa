/** TER-47 · Promotion of a local component to a global template slot.
 *
 * One row per (template, source page, source instance): the idempotency key of
 * the operation and its audit. The slot it names lives in an attested template
 * revision and carries the provenance { page, instance }; when a publication
 * contains it, the source page's own instance fills it at read time (no copy,
 * no rewrite of approved revisions). Same guard as the TER-46 evidence
 * (`illapa_template_evidence_guard`, branch template_promotions): current global
 * template authority, slot present in the revision written in the same
 * transaction with that provenance, a local instance of the current attested
 * revision of a page of the named site with the slot type, and the application
 * attestation over every field it asserts. Append-only.
 *
 * Review of promotions: a slot promoted and not yet in any publication of its
 * template is a pending promotion (`illapa_template_pending_promotions`). A
 * publication that incorporates one needs an independent approval, by someone
 * other than who prepared it (evidence guard). A provenance never appears in a
 * template revision except by a derivation or a recorded promotion of that
 * revision (deferred guard below).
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

  -- Promotions of a structure that no publication of the template contains yet.
  CREATE FUNCTION illapa_template_pending_promotions(p_template integer, p_structure jsonb) RETURNS TABLE (slot_id text, prepared_by integer)
  LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
    SELECT p.slot_id, p.prepared_by FROM template_promotions p
    WHERE p.template_id = p_template
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(p_structure->'slots') s(slot) WHERE s.slot->>'slotId' = p.slot_id)
      AND NOT EXISTS (SELECT 1 FROM template_publications q CROSS JOIN LATERAL jsonb_array_elements(q.structure->'slots') s(slot)
        WHERE q.template_id = p.template_id AND s.slot->>'slotId' = p.slot_id)
  $fn$;

  -- A provenance new to the template comes from its derivation or from the
  -- promotion recorded with that revision (checked at commit, after the row).
  CREATE FUNCTION illapa_template_provenance_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    BEGIN
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NULL; END IF;
      IF NEW.origin <> 'derive' AND EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.structure->'slots') n(slot)
          WHERE n.slot ? 'source'
          AND NOT EXISTS (SELECT 1 FROM template_revisions r CROSS JOIN LATERAL jsonb_array_elements(r.structure->'slots') o(slot)
            WHERE r.template_id = NEW.template_id AND r.revision < NEW.revision AND o.slot->>'slotId' = n.slot->>'slotId')
          AND NOT EXISTS (SELECT 1 FROM template_promotions p WHERE p.template_id = NEW.template_id AND p.revision = NEW.revision
            AND p.slot_id = n.slot->>'slotId' AND p.source_page = n.slot->'source'->>'page' AND p.source_instance = n.slot->'source'->>'instance')) THEN
        RAISE EXCEPTION 'A new provenance comes from a derivation or a promotion recorded with its revision' USING ERRCODE = '23514';
      END IF;
      RETURN NULL;
    END
  $fn$;
  CREATE CONSTRAINT TRIGGER illapa_template_provenance AFTER INSERT ON template_revisions DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION illapa_template_provenance_guard();

  SELECT illapa_apply_privileges();
  DO $grants$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN
      REVOKE UPDATE, DELETE ON template_promotions FROM illapa_app;
      REVOKE UPDATE, DELETE ON template_revisions, template_events, template_publications FROM illapa_app;
      REVOKE DELETE ON template_resources FROM illapa_app;
      EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM illapa_app', pg_get_serial_sequence('template_events', 'id'));
    END IF;
  END $grants$;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  DROP TRIGGER illapa_template_provenance ON template_revisions;
  DROP FUNCTION illapa_template_provenance_guard(), illapa_template_pending_promotions(integer, jsonb);
  DROP TABLE template_promotions;`)
}
