import { sql } from '@payloadcms/db-postgres'
import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { hasGlobalCapability, readAuthority } from '../../access/permissions'
import { requireSession } from '../navigation/requireSession'

/** Usuarios › Auditoría de accesos (/admin/personas/auditoria): eventos reales de
 * `authorization_events`, sin datos de credenciales. Requiere `audit.read`, que
 * también exige la consulta SQL. */
export async function AccessAuditView(props: AdminViewServerProps) {
  requireSession(props, '/admin/personas/auditoria')
  const { req } = props.initPageResult
  const audit = await hasGlobalCapability(req, 'audit.read')
  const events = audit ? await readAuthority(req, async (db, actor) => (await db.execute<{
    id: number; actor_id: number | null; entity: string; operation: string; occurred_at: Date
    account_id: string | null; account_changes: string[]
  }>(sql`SELECT id, actor_id, entity, operation, occurred_at,
    CASE WHEN entity = 'users' THEN COALESCE(after_data->>'id', before_data->>'id') END AS account_id,
    CASE WHEN entity = 'users' AND operation = 'UPDATE' THEN array_remove(ARRAY[
      CASE WHEN before_data->>'role' IS DISTINCT FROM after_data->>'role' THEN 'rol de sistema' END,
      CASE WHEN before_data->>'email' IS DISTINCT FROM after_data->>'email' THEN 'correo' END,
      CASE WHEN after_data->>'credentials_changed' = 'true' THEN 'credenciales' END,
      CASE WHEN before_data->>'lock_until' IS DISTINCT FROM after_data->>'lock_until' THEN 'bloqueo' END
    ], NULL) ELSE ARRAY[]::text[] END AS account_changes
    FROM authorization_events
    WHERE illapa_has_global_capability(${actor}, 'audit.read') ORDER BY id DESC LIMIT 30`)).rows) : []
  return <DefaultTemplate {...props} {...props.initPageResult}>
    <main className="illapa-settings">
      <header><h1>Auditoría de accesos</h1>
        <p>Últimos cambios registrados en cuentas, roles, accesos por sitio y permisos globales.</p></header>
      {audit ? <section className="illapa-settings__group" aria-labelledby="auditoria-accesos">
        <h2 id="auditoria-accesos">Cambios recientes de acceso</h2>
        {events.length ? <ul>{events.map(event => <li key={event.id}>
          {event.operation === 'INSERT' ? 'Alta' : event.operation === 'DELETE' ? 'Revocación' : 'Cambio'} de {
            event.entity === 'users' ? `cuenta #${event.account_id}` :
              event.entity === 'site_memberships' ? 'membresía' : event.entity === 'global_grants' ? 'concesión global' : 'rol'}
          {event.account_changes.length > 0 && ` (${event.account_changes.join(', ')})`}
          {event.actor_id ? ` · usuario #${event.actor_id}` : ' · operación de sistema'} · {new Date(event.occurred_at).toLocaleString('es-PE', { timeZone: 'UTC' })} UTC
        </li>)}</ul> : <p>Por ahora no hay cambios registrados.</p>}
      </section> : <p role="alert">No tiene acceso a la auditoría de accesos. Requiere el permiso global de auditoría.</p>}
    </main>
  </DefaultTemplate>
}
