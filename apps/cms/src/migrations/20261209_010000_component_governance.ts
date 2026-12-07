import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

/** E: nullable additive columns preserve approved snapshots and their hashes.
 * New instances receive schemaVersion=1 in draftInput; historical NULL is v1,
 * never the catalog's future version. No page/version is rewritten. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TYPE enum_component_image_source AS ENUM ('media','external');
    DO $migration$ DECLARE item record; BEGIN
      FOR item IN SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='instance_id'
        AND (table_name LIKE 'pages_blocks_%' OR table_name LIKE '\\_pages\\_v\\_blocks\\_%') LOOP
        EXECUTE format('ALTER TABLE %I ADD COLUMN schema_version numeric CHECK (schema_version IS NULL OR schema_version=1)', item.table_name);
      END LOOP;
    END $migration$;
    ALTER TABLE site_settings ADD COLUMN external_image_hosts varchar;
    ALTER TABLE _site_settings_v ADD COLUMN version_external_image_hosts varchar;
    ALTER TABLE pages_blocks_governed_image ADD COLUMN source enum_component_image_source,
      ADD COLUMN external_url varchar, ADD COLUMN alt varchar, ADD COLUMN license varchar, ADD COLUMN credit varchar;
    ALTER TABLE _pages_v_blocks_governed_image ADD COLUMN source enum_component_image_source,
      ADD COLUMN external_url varchar, ADD COLUMN alt varchar, ADD COLUMN license varchar, ADD COLUMN credit varchar;
    ALTER TABLE pages_blocks_governed_image ALTER COLUMN image_id DROP NOT NULL;
    ALTER TABLE _pages_v_blocks_governed_image ALTER COLUMN image_id DROP NOT NULL;
    ALTER TABLE pages_blocks_governed_image ADD CONSTRAINT illapa_external_image_source CHECK (source IS DISTINCT FROM 'external' OR image_id IS NULL),
      ADD CONSTRAINT illapa_external_image_url CHECK (external_url IS NULL OR (length(external_url)<=2000 AND external_url ~ '^https://[a-z0-9][a-z0-9.-]*\\.[a-z][a-z0-9-]*([/?#]|$)' AND external_url !~ '[[:space:]]'
        AND external_url !~ '^https://([^/?#]+\\.)?(localhost|local|internal|intranet|lan|home|corp|localdomain)([/?#]|$)'));
    ALTER TABLE _pages_v_blocks_governed_image ADD CONSTRAINT illapa_external_image_source CHECK (source IS DISTINCT FROM 'external' OR image_id IS NULL),
      ADD CONSTRAINT illapa_external_image_url CHECK (external_url IS NULL OR (length(external_url)<=2000 AND external_url ~ '^https://[a-z0-9][a-z0-9.-]*\\.[a-z][a-z0-9-]*([/?#]|$)' AND external_url !~ '[[:space:]]'
        AND external_url !~ '^https://([^/?#]+\\.)?(localhost|local|internal|intranet|lan|home|corp|localdomain)([/?#]|$)'));
  `)
}

export async function down(args: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(args.db)
  await args.db.execute(sql`
    DO $protect$ BEGIN
      IF EXISTS(SELECT 1 FROM _pages_v_blocks_governed_image WHERE source IS NOT NULL OR external_url IS NOT NULL OR alt IS NOT NULL OR license IS NOT NULL OR credit IS NOT NULL)
        OR EXISTS(SELECT 1 FROM _site_settings_v WHERE version_external_image_hosts IS NOT NULL) THEN
        RAISE EXCEPTION 'Component governance rollback would discard versioned policy or image data; restore a compatible backup instead';
      END IF;
    END $protect$;
    ALTER TABLE pages_blocks_governed_image DROP CONSTRAINT illapa_external_image_source, DROP CONSTRAINT illapa_external_image_url,
      DROP COLUMN source, DROP COLUMN external_url, DROP COLUMN alt, DROP COLUMN license, DROP COLUMN credit;
    ALTER TABLE _pages_v_blocks_governed_image DROP CONSTRAINT illapa_external_image_source, DROP CONSTRAINT illapa_external_image_url,
      DROP COLUMN source, DROP COLUMN external_url, DROP COLUMN alt, DROP COLUMN license, DROP COLUMN credit;
    DROP TYPE enum_component_image_source;
    ALTER TABLE site_settings DROP COLUMN external_image_hosts;
    ALTER TABLE _site_settings_v DROP COLUMN version_external_image_hosts;
    DO $migration$ DECLARE item record; BEGIN
      FOR item IN SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='schema_version'
        AND (table_name LIKE 'pages_blocks_%' OR table_name LIKE '\\_pages\\_v\\_blocks\\_%') LOOP
        EXECUTE format('ALTER TABLE %I DROP COLUMN schema_version', item.table_name);
      END LOOP;
    END $migration$;
  `)
}
