/** HU-00 (RF-03) · URL del frontend de un sitio, auditada.
 *
 * `sites.frontend_url` es opcional y guarda solo un origen (esquema, host y
 * puerto). Hasta ahora los cambios de `sites` no se auditaban: desde aquí, todo
 * cambio de esa URL (alta con URL, cambio o vaciado) queda en
 * `authorization_events` con `entity = 'sites'`, el actor y el estado anterior y
 * posterior `{ id, site_id, site_key, frontend_url }`. `site_id` es el id
 * numérico del sitio, que es lo que la pantalla de auditoría convierte a entero;
 * la clave estable (`illapa-es`) va en `site_key`.
 *
 * Con la credencial de ejecución sola no se puede cambiar la URL: el trigger
 * exige el actor atestiguado por el proceso del CMS
 * (`illapa_authorization_actor`, que devuelve NULL sin actor: por eso el
 * rechazo se lanza aquí) y que ese actor tenga `sites.manage`. Las sesiones del
 * propietario del esquema (migraciones, restauraciones) quedan exentas, como en
 * 20261205_110200_ter45_user_authority, y su cambio se registra igualmente.
 * El trigger es AFTER porque Payload puede escribir con un upsert.
 *
 * Los demás datos del sitio no cambian de régimen: si la URL no cambia, el
 * trigger no hace nada. Aditiva: columna anulable, ninguna fila se reescribe.
 * `down` solo sobre una base desechable atestiguada (se pierde la URL guardada).
 */
import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "sites" ADD COLUMN "frontend_url" varchar;
    ALTER TABLE sites ADD CONSTRAINT illapa_site_frontend_url_origin CHECK (frontend_url IS NULL
      OR (length(frontend_url) <= 300 AND frontend_url ~ '^https?://[^/?#@[:space:]]+$'));

    CREATE FUNCTION illapa_site_frontend_url_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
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

    CREATE TRIGGER illapa_site_frontend_url_audit AFTER INSERT OR UPDATE ON sites
      FOR EACH ROW EXECUTE FUNCTION illapa_site_frontend_url_audit();

    -- Fija search_path y retira EXECUTE a PUBLIC en la función nueva.
    SELECT illapa_apply_privileges();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
    DROP TRIGGER illapa_site_frontend_url_audit ON sites;
    DROP FUNCTION illapa_site_frontend_url_audit();
    ALTER TABLE sites DROP CONSTRAINT illapa_site_frontend_url_origin;
    ALTER TABLE "sites" DROP COLUMN "frontend_url";
  `)
}
