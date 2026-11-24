import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    CREATE TABLE media_withdrawals (
      media_id integer PRIMARY KEY REFERENCES media(id),
      reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 2000),
      actor_id integer NOT NULL,
      occurred_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TRIGGER immutable_media_withdrawals BEFORE UPDATE OR DELETE ON media_withdrawals
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE UNIQUE INDEX media_revision_site_uidx ON media(revision,site_id);
    ALTER TABLE media ADD COLUMN previous_revision varchar UNIQUE,
      ADD CONSTRAINT media_previous_revision_site_fk FOREIGN KEY (previous_revision,site_id) REFERENCES media(revision,site_id),
      ADD CONSTRAINT media_previous_revision_not_self CHECK (previous_revision IS NULL OR previous_revision <> revision);
    ALTER TABLE media DROP CONSTRAINT media_state_check, ADD CONSTRAINT media_state_check
      CHECK (state IN ('draft','returned','superseded','in-review','approved','published'));
    UPDATE media m SET state='returned' WHERE state='draft' AND
      (SELECT action FROM media_events WHERE media_id=m.id ORDER BY id DESC LIMIT 1)='return';
    CREATE VIEW available_media AS SELECT m.* FROM media m WHERE m.revision IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM media_withdrawals w WHERE w.media_id=m.id);
    CREATE TABLE media_upload_windows (actor_id integer PRIMARY KEY, opened_at timestamptz NOT NULL, attempts integer NOT NULL);
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`
    DROP VIEW available_media;
    DROP TABLE media_upload_windows, media_withdrawals;
    UPDATE media SET state='draft' WHERE state IN ('returned','superseded');
    ALTER TABLE media DROP COLUMN previous_revision, DROP CONSTRAINT media_state_check,
      ADD CONSTRAINT media_state_check CHECK (state IN ('draft','in-review','approved','published'));
    DROP INDEX media_revision_site_uidx;
  `)
}
