import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

/** Durable input and exact route ownership for a verified, atomic legacy cutover.
 * Transfer evidence names the migration actor and the exact historical event;
 * it never attributes a new approval to the former reviewer. */
export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    ALTER TABLE legacy_migration_runs ADD COLUMN baseline jsonb;
    ALTER TABLE legacy_content_map ADD COLUMN original_claims jsonb NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN provenance jsonb NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE route_events ADD COLUMN transfer_source_event bigint REFERENCES route_events(id) ON DELETE RESTRICT,
      ADD COLUMN transfer_run uuid REFERENCES legacy_migration_runs(id) ON DELETE RESTRICT;
    ALTER TABLE route_events DROP CONSTRAINT route_events_publication_mode_check;
    ALTER TABLE route_events ADD CONSTRAINT route_events_publication_mode_check CHECK (
      (publication_mode = 'reviewed' AND reviewer_id IS NOT NULL) OR
      (publication_mode = 'direct' AND reviewer_id IS NULL AND content_hash IS NOT NULL) OR
      (publication_mode = 'transfer' AND reviewer_id IS NULL AND content_hash IS NOT NULL
        AND transfer_source_event IS NOT NULL AND transfer_run IS NOT NULL AND transferred_from_collection IS NOT NULL));
    CREATE FUNCTION illapa_transfer_owner() RETURNS trigger LANGUAGE plpgsql AS $fn$
      BEGIN
        IF NEW.publication_mode = 'transfer' AND NOT pg_has_role(session_user,
            (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
          RAISE EXCEPTION 'Route transfers require the owner migration job' USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
      END
    $fn$;
    CREATE TRIGGER illapa_transfer_owner BEFORE INSERT ON route_events FOR EACH ROW EXECUTE FUNCTION illapa_transfer_owner();
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`
    DO $fn$ BEGIN
      IF EXISTS (SELECT 1 FROM route_events WHERE publication_mode = 'transfer') OR EXISTS (SELECT 1 FROM legacy_content_map WHERE provenance <> '{}'::jsonb) THEN
        RAISE EXCEPTION 'Retained migration evidence exists: restore a pre-migration backup';
      END IF;
    END $fn$;
    DROP TRIGGER illapa_transfer_owner ON route_events;
    DROP FUNCTION illapa_transfer_owner();
    ALTER TABLE route_events DROP CONSTRAINT route_events_publication_mode_check;
    ALTER TABLE route_events ADD CONSTRAINT route_events_publication_mode_check CHECK (
      (publication_mode = 'reviewed' AND reviewer_id IS NOT NULL) OR (publication_mode = 'direct' AND reviewer_id IS NULL AND content_hash IS NOT NULL));
    ALTER TABLE route_events DROP COLUMN transfer_source_event, DROP COLUMN transfer_run;
    ALTER TABLE legacy_content_map DROP COLUMN original_claims, DROP COLUMN provenance;
    ALTER TABLE legacy_migration_runs DROP COLUMN baseline;
  `)
}
