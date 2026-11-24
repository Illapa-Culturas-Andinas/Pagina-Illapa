import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

const referenceTables = ['pages','articles','experiences','destinations','tours']
  .flatMap(name => [name + '_media_references', '_' + name + '_v_version_media_references'])

export async function up({ db }: MigrateUpArgs) {
  // Existing unclassified uploads keep NULL ownership and cannot be served.
  await db.execute(sql`
    ALTER TABLE media ADD COLUMN site_id integer CONSTRAINT media_site_id_sites_id_fk REFERENCES sites(id) ON DELETE RESTRICT,
      ADD COLUMN revision varchar UNIQUE, ADD COLUMN state varchar CHECK(state IN ('draft','in-review','approved','published')),
      ADD COLUMN author_id integer, ADD COLUMN reviewer_id integer,
      ADD COLUMN license varchar, ADD COLUMN rights_evidence varchar, ADD COLUMN manifest jsonb;
    ALTER TABLE media ADD COLUMN kind varchar GENERATED ALWAYS AS (CASE WHEN manifest ? 'document' THEN 'document' WHEN manifest IS NOT NULL THEN 'image' END) STORED;
    CREATE INDEX media_site_idx ON media(site_id);
    CREATE TABLE media_events (id bigserial PRIMARY KEY,media_id integer NOT NULL REFERENCES media(id),
      revision varchar NOT NULL,action varchar NOT NULL,actor_id integer NOT NULL,occurred_at timestamptz NOT NULL DEFAULT now());
    CREATE TRIGGER immutable_media_events BEFORE UPDATE OR DELETE ON media_events
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE FUNCTION illapa_media_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP='DELETE' OR (to_jsonb(OLD) - ARRAY['state','reviewer_id','updated_at','kind']) IS DISTINCT FROM
        (to_jsonb(NEW) - ARRAY['state','reviewer_id','updated_at','kind']) OR OLD.state='published' THEN
        RAISE EXCEPTION 'Immutable media revision';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER immutable_media BEFORE UPDATE OR DELETE ON media FOR EACH ROW EXECUTE FUNCTION illapa_media_immutable();
    CREATE TRIGGER immutable_media_locales BEFORE UPDATE OR DELETE ON media_locales FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
  `)
  for (const table of referenceTables) {
    await db.execute(sql`ALTER TYPE ${sql.identifier('enum_' + table + '_usage')} ADD VALUE IF NOT EXISTS 'document'`)
    await db.execute(sql`ALTER TABLE ${sql.identifier(table)} ADD COLUMN asset_id integer CONSTRAINT ${sql.identifier(table + '_asset_id_media_id_fk')} REFERENCES media(id) ON DELETE RESTRICT`)
    await db.execute(sql`CREATE INDEX ${sql.identifier(table + '_asset_idx')} ON ${sql.identifier(table)}(asset_id)`)
  }
}

export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  for (const table of referenceTables) await db.execute(sql`ALTER TABLE ${sql.identifier(table)} DROP COLUMN asset_id`)
  await db.execute(sql`DROP TABLE media_events;
    DROP TRIGGER immutable_media_locales ON media_locales; DROP TRIGGER immutable_media ON media; DROP FUNCTION illapa_media_immutable();
    ALTER TABLE media DROP COLUMN site_id,DROP COLUMN revision,DROP COLUMN state,DROP COLUMN author_id,DROP COLUMN reviewer_id,
      DROP COLUMN license,DROP COLUMN rights_evidence,DROP COLUMN kind,DROP COLUMN manifest;`)
}
