import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { capabilityCatalog } from '../../access/capabilities'
import { hasGlobalCapability } from '../../access/permissions'
import { requireSession } from '../navigation/requireSession'
import { readEffectivePermissions } from './authorityRead'

type Permissions = NonNullable<Awaited<ReturnType<typeof readEffectivePermissions>>>['global_permissions']

function PermissionList({ permissions }: { permissions: Permissions }) {
  if (!permissions.length) return <p>Sin permisos efectivos.</p>
  return <ul>{permissions.map(({ capability, sources }) => <li key={capability}>
    <strong>{capabilityCatalog[capability]?.label ?? capability}</strong>
    <ul>{sources.map(source => <li key={`${source.kind}-${source.id}`}>
      {source.kind === 'membership' ? `Rol ${source.name} · membresía #${source.id}` :
        source.kind === 'grant' ? `Rol ${source.name} · concesión #${source.id}` : source.name}
    </li>)}</ul>
  </li>)}</ul>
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
  const result = audit && email ? await readEffectivePermissions(req, email, site) : undefined
  const sites = audit ? await req.payload.find({ collection: 'sites', req, overrideAccess: false, depth: 0, limit: 0, pagination: false, sort: 'name' }) : undefined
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
          {result.locked && <p>La cuenta está bloqueada temporalmente.</p>}
          <h3>Permisos globales de {result.email}</h3><PermissionList permissions={result.global_permissions} />
          {result.site_name && <><h3>Permisos en {result.site_name}</h3>
            {result.site_status === 'archived' && <p>El sitio está archivado y queda fuera del selector de sitios activos.</p>}
            <PermissionList permissions={result.site_permissions} /></>}
          {site && !result.site_name && <p role="status">El sitio indicado no está disponible.</p>}
        </div>}
      </section> : <p role="alert">No tiene acceso a la consulta de permisos. Requiere el permiso global de auditoría.</p>}
    </main>
  </DefaultTemplate>
}
