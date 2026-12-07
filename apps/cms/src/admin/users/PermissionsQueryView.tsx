import { sql } from '@payloadcms/db-postgres'
import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { capabilityCatalog, type Capability } from '../../access/capabilities'
import { hasGlobalCapability, readAuthority } from '../../access/permissions'
import { requireSession } from '../navigation/requireSession'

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

/** Usuarios › Consultar permisos (/admin/personas/consulta): capacidades
 * efectivas de una cuenta, globales y en un sitio. Requiere `audit.read`, que
 * también exige la consulta SQL. */
export async function PermissionsQueryView(props: AdminViewServerProps) {
  requireSession(props, '/admin/personas/consulta')
  const { req } = props.initPageResult
  const audit = await hasGlobalCapability(req, 'audit.read')
  const emailParam = props.searchParams?.email
  const siteParam = props.searchParams?.site
  const email = typeof emailParam === 'string' ? emailParam.trim().slice(0, 254) : ''
  const site = typeof siteParam === 'string' ? siteParam.trim().slice(0, 64) : ''
  const result = audit && email ? await effectivePermissions(req, email, site) : undefined
  const sites = audit ? await req.payload.find({ collection: 'sites', req, overrideAccess: false, depth: 0, limit: 0, pagination: false, sort: 'name' }) : undefined
  const labels = (caps: Capability[]) => caps.length ?
    <ul>{caps.map(cap => <li key={cap}>{capabilityCatalog[cap]?.label ?? cap}</li>)}</ul> : <p>Sin permisos efectivos.</p>
  return <DefaultTemplate {...props} {...props.initPageResult}>
    <main className="illapa-settings">
      <header><h1>Consultar permisos</h1>
        <p>Compruebe las capacidades efectivas de una cuenta, en el ámbito global y en un sitio concreto.</p></header>
      {audit ? <section className="illapa-settings__group" aria-labelledby="permisos-efectivos">
        <h2 id="permisos-efectivos">Permisos efectivos</h2>
        <form method="get" action="/admin/personas/consulta">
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
      </section> : <p role="alert">No tiene acceso a la consulta de permisos. Requiere el permiso global de auditoría.</p>}
    </main>
  </DefaultTemplate>
}
