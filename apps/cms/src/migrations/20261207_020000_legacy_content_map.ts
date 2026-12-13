/** TER-37/38 · ADR-007 §4 M1 (legacy_content_map) and the persistence that the
 * M2 copy and M4 read-only step need. Schema only: no content is copied here.
 * The copy is an explicit, owner-run operation (scripts/legacy-migration.ts,
 * docs/runbooks/LEGACY_CONTENT_MIGRATION.md), never part of `payload migrate`.
 *
 * - legacy_content_map: traceable correspondence former document ↔ page, with
 *   the legacy evidence the copy relied on (published version and digest) and
 *   the page versions created from it. Written only by the schema owner.
 * - route_events.transferred_from_*: an attested route transfer is the route
 *   event of the new owner naming the previous owner, at the same pathname
 *   (ADR-007 §2.5); historical (`previous`) reservations are never transferred.
 * - legacy_site_freeze (M4): once a site is migrated its former collections are
 *   read-only. PostgreSQL refuses any new legacy revision or editorial event of a
 *   frozen site or a mapped document from the runtime role, as the application
 *   does (editorial/legacyFreeze.ts).
 */
import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE route_events ADD COLUMN transferred_from_collection text, ADD COLUMN transferred_from_document text,
    ADD CONSTRAINT route_events_transfer_check CHECK ((transferred_from_collection IS NULL) = (transferred_from_document IS NULL)
      AND (transferred_from_collection IS NULL OR old_pathname = pathname AND transferred_from_collection IN ('tours','destinations','experiences','articles','pages')
        AND transferred_from_collection <> collection));

  CREATE TABLE legacy_migration_runs (
    id uuid PRIMARY KEY,
    site_id integer NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
    operation text NOT NULL CHECK (operation IN ('apply', 'rollback')),
    phase text NOT NULL CHECK (phase IN ('started', 'copied', 'verified', 'failed', 'rolled-back')),
    report jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(report) = 'object'),
    started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    finished_at timestamptz
  );

  CREATE TABLE legacy_content_map (
    site_id integer NOT NULL,
    legacy_collection text NOT NULL CHECK (legacy_collection IN ('tours','destinations','experiences','articles')),
    legacy_id text NOT NULL,
    page_collection text NOT NULL DEFAULT 'pages' CHECK (page_collection = 'pages'),
    page_id text NOT NULL,
    state text NOT NULL CHECK (state IN ('copied', 'transferred', 'rolled-back')),
    legacy_state text NOT NULL,
    legacy_version text NOT NULL,
    legacy_published_version text,
    legacy_content_hash text CHECK (legacy_content_hash ~ '^[a-f0-9]{64}$'),
    legacy_pathname text,
    page_version text,
    page_draft_version text,
    run_id uuid NOT NULL REFERENCES legacy_migration_runs(id) ON DELETE RESTRICT,
    migrated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    rolled_back_at timestamptz,
    PRIMARY KEY (legacy_collection, legacy_id),
    UNIQUE (page_id),
    FOREIGN KEY (site_id, legacy_collection, legacy_id) REFERENCES editorial_resources(site_id, collection, document_id) ON DELETE RESTRICT,
    FOREIGN KEY (site_id, page_collection, page_id) REFERENCES editorial_resources(site_id, collection, document_id) ON DELETE RESTRICT,
    CHECK ((legacy_published_version IS NULL) = (legacy_content_hash IS NULL) AND (legacy_published_version IS NULL) = (legacy_pathname IS NULL)),
    CHECK (state <> 'transferred' OR legacy_published_version IS NOT NULL AND page_version IS NOT NULL),
    CHECK ((state = 'rolled-back') = (rolled_back_at IS NOT NULL))
  );
  CREATE INDEX legacy_content_map_site ON legacy_content_map(site_id, state);

  CREATE TABLE legacy_site_freeze (
    site_id integer PRIMARY KEY REFERENCES sites(id) ON DELETE RESTRICT,
    run_id uuid NOT NULL REFERENCES legacy_migration_runs(id) ON DELETE RESTRICT,
    frozen_at timestamptz NOT NULL DEFAULT clock_timestamp()
  );

  -- M4 in PostgreSQL: the runtime role cannot write new revisions or events of
  -- former collections on a frozen site, nor of a document already mapped.
  CREATE FUNCTION illapa_legacy_read_only() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE v_site integer;
    BEGIN
      IF NEW.collection NOT IN ('tours','destinations','experiences','articles') THEN RETURN NEW; END IF;
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NEW; END IF;
      IF TG_TABLE_NAME = 'editorial_revisions' THEN v_site := NEW.site_id;
      ELSE SELECT site_id INTO v_site FROM editorial_resources WHERE collection = NEW.collection AND document_id = NEW.document_id; END IF;
      IF EXISTS (SELECT 1 FROM legacy_site_freeze WHERE site_id = v_site)
          OR EXISTS (SELECT 1 FROM legacy_content_map WHERE legacy_collection = NEW.collection AND legacy_id = NEW.document_id AND state <> 'rolled-back') THEN
        RAISE EXCEPTION 'Legacy content is read-only after its migration to pages' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;
  CREATE TRIGGER illapa_legacy_read_only BEFORE INSERT ON editorial_revisions FOR EACH ROW EXECUTE FUNCTION illapa_legacy_read_only();
  CREATE TRIGGER illapa_legacy_read_only BEFORE INSERT ON editorial_events FOR EACH ROW EXECUTE FUNCTION illapa_legacy_read_only();
  CREATE TRIGGER immutable_legacy_migration_runs BEFORE DELETE ON legacy_migration_runs FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER retained_legacy_content_map BEFORE DELETE OR TRUNCATE ON legacy_content_map FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();

  ALTER FUNCTION illapa_apply_privileges() RENAME TO illapa_apply_base_privileges_ter37_legacy;
  CREATE FUNCTION illapa_apply_privileges() RETURNS void LANGUAGE plpgsql AS $fn$
    BEGIN
      PERFORM illapa_apply_base_privileges_ter37_legacy();
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN
        -- Read for the compatibility projection and the read-only checks; only the schema owner migrates.
        REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON legacy_content_map, legacy_migration_runs, legacy_site_freeze FROM illapa_app;
        GRANT SELECT ON legacy_content_map, legacy_migration_runs, legacy_site_freeze TO illapa_app;
      END IF;
    END
  $fn$;
  SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  DO $fn$ BEGIN
    IF EXISTS (SELECT 1 FROM legacy_content_map) OR EXISTS (SELECT 1 FROM route_events WHERE transferred_from_collection IS NOT NULL) THEN
      RAISE EXCEPTION 'Migrated content exists: run the legacy migration rollback, then use a pre-migration backup';
    END IF;
  END $fn$;
  DROP FUNCTION illapa_apply_privileges();
  ALTER FUNCTION illapa_apply_base_privileges_ter37_legacy() RENAME TO illapa_apply_privileges;
  DROP TRIGGER illapa_legacy_read_only ON editorial_revisions;
  DROP TRIGGER illapa_legacy_read_only ON editorial_events;
  DROP FUNCTION illapa_legacy_read_only();
  DROP TABLE legacy_site_freeze, legacy_content_map, legacy_migration_runs;
  ALTER TABLE route_events DROP CONSTRAINT route_events_transfer_check, DROP COLUMN transferred_from_collection, DROP COLUMN transferred_from_document;
  SELECT illapa_apply_privileges();
  `)
}
