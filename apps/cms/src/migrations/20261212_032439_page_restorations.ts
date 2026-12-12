/** HU-07 (RF-22) · Origen de las restauraciones de una página.
 *
 * Restaurar una versión publicada crea una versión nueva en borrador y se
 * registra en `editorial_events` como la edición que es (`edit`), de modo que
 * la atestación y los triggers de autoridad no cambian. Esta tabla guarda de
 * qué publicación salió esa versión: versión de origen, su huella y quién
 * restauró. Es evidencia: solo admite inserciones (`illapa_immutable_evidence`)
 * y un trigger exige que el origen sea una publicación de ese mismo documento,
 * con la huella que consta en `editorial_revisions`, y que quien restaura sea
 * el autor de la versión nueva.
 *
 * Aditiva: no toca filas ni tablas existentes ni el esquema que genera Payload
 * (la instantánea `.json` es igual a la anterior). Los permisos son los
 * generales de `illapa_apply_privileges()`. `down` solo sobre una base
 * desechable atestiguada: se pierde el origen de las restauraciones, no las
 * versiones restauradas.
 */
import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    CREATE TABLE editorial_restorations (
      id bigserial PRIMARY KEY,
      collection text NOT NULL CHECK (collection = 'pages'),
      document_id text NOT NULL,
      version_id text NOT NULL,
      source_version_id text NOT NULL,
      source_content_hash text NOT NULL,
      actor_id integer NOT NULL,
      occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      CONSTRAINT editorial_restorations_version UNIQUE (collection, document_id, version_id),
      CONSTRAINT editorial_restorations_distinct CHECK (version_id <> source_version_id),
      FOREIGN KEY (collection, document_id, version_id) REFERENCES editorial_revisions(collection, document_id, version_id),
      FOREIGN KEY (collection, document_id, source_version_id) REFERENCES editorial_revisions(collection, document_id, version_id)
    );

    CREATE FUNCTION illapa_restoration_source() RETURNS trigger LANGUAGE plpgsql
      SET search_path = pg_catalog, public, pg_temp AS $fn$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM editorial_revisions r
          WHERE r.collection = NEW.collection AND r.document_id = NEW.document_id AND r.version_id = NEW.source_version_id
            AND r.content_hash = NEW.source_content_hash
            AND EXISTS (SELECT 1 FROM editorial_events e WHERE e.collection = r.collection AND e.document_id = r.document_id
              AND e.version_id = r.version_id AND e.action = 'publish')) THEN
          RAISE EXCEPTION 'El origen de una restauración debe ser una publicación de la misma página' USING ERRCODE = '23514';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM editorial_revisions r
          WHERE r.collection = NEW.collection AND r.document_id = NEW.document_id AND r.version_id = NEW.version_id
            AND r.author_id = NEW.actor_id) THEN
          RAISE EXCEPTION 'Quien restaura debe ser el autor de la versión restaurada' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
      END
    $fn$;
    CREATE TRIGGER illapa_restoration_source BEFORE INSERT ON editorial_restorations
      FOR EACH ROW EXECUTE FUNCTION illapa_restoration_source();
    CREATE TRIGGER immutable_editorial_restorations BEFORE UPDATE OR DELETE ON editorial_restorations
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();

    SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
    DROP TABLE editorial_restorations;
    DROP FUNCTION illapa_restoration_source();
    SELECT illapa_apply_privileges();
  `)
}
