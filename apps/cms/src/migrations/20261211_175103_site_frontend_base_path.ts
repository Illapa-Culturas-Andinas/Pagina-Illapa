/** HU-01 (RF-04) · Ruta base del sitio en su frontend, guardada al comprobar la web.
 *
 * `sites.frontend_base_path` (`/`, `/es/`, `/pt/`) es la ruta bajo la que la web
 * registrada en `frontend_url` declara servir el sitio. El CMS la guarda en la
 * misma escritura que la URL (HU-00) y con ella compone la dirección de cada
 * página publicada sin consultar la web en cada lectura. No hay ruta base sin
 * URL, y solo admite el patrón del contrato de identidad del frontend.
 *
 * La función de auditoría de HU-00 pasa a dispararse por cualquiera de las dos
 * columnas y el evento de `authorization_events` incluye `frontend_base_path`
 * antes y después; el actor atestiguado con `sites.manage` se exige igual. El
 * trigger no cambia: `CREATE OR REPLACE` conserva propietario y permisos; el
 * `search_path` se fija en la propia función y `illapa_apply_privileges()` lo
 * reafirma junto con la retirada de EXECUTE a PUBLIC.
 *
 * Aditiva: columna anulable y ninguna fila se reescribe. Los sitios que ya
 * tenían URL quedan sin ruta base hasta que se vuelva a guardar su ficha.
 * `down` solo sobre una base desechable atestiguada (se pierde la ruta base) y
 * devuelve la función al texto de 20261210_010000_site_frontend_url.
 */
import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "sites" ADD COLUMN "frontend_base_path" varchar;
    ALTER TABLE sites ADD CONSTRAINT illapa_site_frontend_base_path CHECK (frontend_base_path IS NULL
      OR (frontend_url IS NOT NULL AND length(frontend_base_path) <= 240
        AND frontend_base_path ~ '^/([a-z0-9]+(-[a-z0-9]+)*/)*$'));

    CREATE OR REPLACE FUNCTION illapa_site_frontend_url_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
      SET search_path = pg_catalog, public, pg_temp AS $fn$
      DECLARE actor integer; before_state jsonb;
      BEGIN
        IF TG_OP = 'UPDATE' THEN
          IF NEW.frontend_url IS NOT DISTINCT FROM OLD.frontend_url
            AND NEW.frontend_base_path IS NOT DISTINCT FROM OLD.frontend_base_path THEN RETURN NULL; END IF;
          before_state := jsonb_build_object('id', OLD.id, 'site_id', OLD.id, 'site_key', OLD.site_id,
            'frontend_url', OLD.frontend_url, 'frontend_base_path', OLD.frontend_base_path);
        ELSIF NEW.frontend_url IS NULL THEN
          -- Sin URL no hay ruta base (illapa_site_frontend_base_path).
          RETURN NULL;
        END IF;

        actor := illapa_authorization_actor();
        IF NOT pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
          IF actor IS NULL OR actor = 0 THEN
            RAISE EXCEPTION 'Application actor attestation required' USING ERRCODE = '42501';
          END IF;
          IF NOT illapa_has_global_capability(actor, 'sites.manage') THEN
            RAISE EXCEPTION 'Cambiar la URL del frontend de un sitio requiere el permiso de gestión de sitios.' USING ERRCODE = '42501';
          END IF;
        END IF;

        INSERT INTO authorization_events(actor_id, entity, operation, before_data, after_data)
          VALUES (NULLIF(actor, 0), 'sites', TG_OP, before_state,
            jsonb_build_object('id', NEW.id, 'site_id', NEW.id, 'site_key', NEW.site_id,
              'frontend_url', NEW.frontend_url, 'frontend_base_path', NEW.frontend_base_path));
        RETURN NULL;
      END
    $fn$;

    -- Reafirma search_path y la retirada de EXECUTE a PUBLIC en la función reemplazada.
    SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION illapa_site_frontend_url_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
      SET search_path = pg_catalog, public, pg_temp AS $fn$
      DECLARE actor integer; before_state jsonb;
      BEGIN
        IF TG_OP = 'UPDATE' THEN
          IF NEW.frontend_url IS NOT DISTINCT FROM OLD.frontend_url THEN RETURN NULL; END IF;
          before_state := jsonb_build_object('id', OLD.id, 'site_id', OLD.id, 'site_key', OLD.site_id, 'frontend_url', OLD.frontend_url);
        ELSIF NEW.frontend_url IS NULL THEN
          RETURN NULL;
        END IF;

        actor := illapa_authorization_actor();
        IF NOT pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
          IF actor IS NULL OR actor = 0 THEN
            RAISE EXCEPTION 'Application actor attestation required' USING ERRCODE = '42501';
          END IF;
          IF NOT illapa_has_global_capability(actor, 'sites.manage') THEN
            RAISE EXCEPTION 'Cambiar la URL del frontend de un sitio requiere el permiso de gestión de sitios.' USING ERRCODE = '42501';
          END IF;
        END IF;

        INSERT INTO authorization_events(actor_id, entity, operation, before_data, after_data)
          VALUES (NULLIF(actor, 0), 'sites', TG_OP, before_state,
            jsonb_build_object('id', NEW.id, 'site_id', NEW.id, 'site_key', NEW.site_id, 'frontend_url', NEW.frontend_url));
        RETURN NULL;
      END
    $fn$;
    SELECT illapa_apply_privileges();
    ALTER TABLE sites DROP CONSTRAINT illapa_site_frontend_base_path;
    ALTER TABLE "sites" DROP COLUMN "frontend_base_path";
  `)
}
