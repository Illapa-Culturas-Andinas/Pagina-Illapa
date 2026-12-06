import { sql } from '@payloadcms/db-postgres'
import Link from 'next/link'
import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { capabilityCatalog, type Capability } from '../../access/capabilities'
import { hasGlobalCapability, readAuthority } from '../../access/permissions'

async function effectivePermissions(req: AdminViewServerProps['initPageResult']['req'], email: string, site: string) {
  return readAuthority(req, async (db, actor) => {
    const { rows } = await db.execute<{ email: string; site_name: string | null; global_caps: Capability[]; site_caps: Capability[] }>(sql`
      SELECT u.email, s.name AS site_name,
        ARRAY(SELECT c FROM illapa_global_capabilities(u.id) c ORDER BY c) AS global_caps,
        ARRAY(SELECT c FROM illapa_site_capabilities(u.id, s.id) c ORDER BY c) AS site_caps
      FROM users u LEFT JOIN sites s ON s.site_id = ${site}
      WHERE lower(u.email) = lower(${email}) AND illapa_has_global_capability(${actor}, 'audit.read') LIMIT 1`)
    return rows[0]
  })
}

export async function UsersView(props: AdminViewServerProps) {
  const { req } = props.initPageResult
  const [users, roles, grants, audit] = await Promise.all([
    hasGlobalCapability(req, 'users.manage'), hasGlobalCapability(req, 'roles.manage'),
    hasGlobalCapability(req, 'memberships.manage'), hasGlobalCapability(req, 'audit.read'),
  ])
  const emailParam = props.searchParams?.email
  const siteParam = props.searchParams?.site
  const email = typeof emailParam === 'string' ? emailParam.trim().slice(0, 254) : ''
  const site = typeof siteParam === 'string' ? siteParam.trim().slice(0, 64) : ''
  const result = audit && email ? await effectivePermissions(req, email, site) : undefined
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
  const sites = audit ? await req.payload.find({ collection: 'sites', req, overrideAccess: false, depth: 0, limit: 0, pagination: false, sort: 'name' }) : undefined
  const labels = (caps: Capability[]) => caps.length ?
    <ul>{caps.map(cap => <li key={cap}>{capabilityCatalog[cap]?.label ?? cap}</li>)}</ul> : <p>Sin permisos efectivos.</p>
  return <DefaultTemplate {...props} {...props.initPageResult}>
    <main className="illapa-settings">
      <header><h1>Usuarios</h1></header>
      <nav aria-label="Administración de usuarios">
        <ul className="illapa-settings__group">
          {users && <li><Link href="/admin/collections/users">Todos los usuarios</Link></li>}
          {roles && <li><Link href="/admin/collections/authorization-roles">Roles y capacidades</Link></li>}
          {grants && <li><Link href="/admin/collections/site-memberships">Membresías de sitios</Link></li>}
          {grants && <li><Link href="/admin/collections/global-grants">Concesiones globales</Link></li>}
        </ul>
      </nav>
      {audit && <section className="illapa-settings__group" aria-labelledby="permisos-efectivos">
        <h2 id="permisos-efectivos">Permisos efectivos</h2>
        <form method="get" action="/admin/personas">
          <p><label>Correo de la persona <input type="email" name="email" required maxLength={254} defaultValue={email} /></label></p>
          <p><label htmlFor="effective-site">Sitio</label> <select id="effective-site" name="site" defaultValue={site}>
            <option value="">Permisos globales</option>
            {sites?.docs.map(item => <option value={item.siteId} key={item.id}>{item.name}</option>)}
          </select></p>
          <button type="submit">Consultar permisos</button>
        </form>
        {email && !result && <p role="status">No se encontró una cuenta con ese correo.</p>}
        {result && <div aria-live="polite">
          <h3>Permisos globales de {result.email}</h3>{labels(result.global_caps)}
          {result.site_name && <><h3>Permisos en {result.site_name}</h3>{labels(result.site_caps)}</>}
          {site && !result.site_name && <p role="status">El sitio indicado no está disponible.</p>}
        </div>}
      </section>}
      {audit && <section className="illapa-settings__group" aria-labelledby="auditoria-accesos">
        <h2 id="auditoria-accesos">Cambios recientes de acceso</h2>
        {events.length ? <ul>{events.map(event => <li key={event.id}>
          {event.operation === 'INSERT' ? 'Alta' : event.operation === 'DELETE' ? 'Revocación' : 'Cambio'} de {
            event.entity === 'users' ? `cuenta #${event.account_id}` :
              event.entity === 'site_memberships' ? 'membresía' : event.entity === 'global_grants' ? 'concesión global' : 'rol'}
          {event.account_changes.length > 0 && ` (${event.account_changes.join(', ')})`}
          {event.actor_id ? ` · usuario #${event.actor_id}` : ' · operación de sistema'} · {new Date(event.occurred_at).toLocaleString('es-PE', { timeZone: 'UTC' })} UTC
        </li>)}</ul> : <p>Por ahora no hay cambios registrados.</p>}
      </section>}
      {!users && !roles && !grants && !audit && <p>No tiene acceso a la administración de usuarios.</p>}
    </main>
  </DefaultTemplate>
}
