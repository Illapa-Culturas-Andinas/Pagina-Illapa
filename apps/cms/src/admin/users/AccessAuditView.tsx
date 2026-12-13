import { DefaultTemplate } from '@payloadcms/next/templates'
import Link from 'next/link'
import type { AdminViewServerProps } from 'payload'
import { hasGlobalCapability } from '../../access/permissions'
import { requireSession } from '../navigation/requireSession'
import { auditEntityLabel, frontendBasePathChange, frontendUrlChange } from './auditLabels'
import { readAccessAudit } from './authorityRead'

const path = '/admin/personas/auditoria'
const dateFormat = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'medium' })

function cursor(value: unknown) {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n ? value : null
}

export async function AccessAuditView(props: AdminViewServerProps) {
  requireSession(props, path)
  const { req } = props.initPageResult
  const rawAccount = props.searchParams?.cuenta
  const account = typeof rawAccount === 'string' && /^[1-9][0-9]{0,9}$/.test(rawAccount) && Number(rawAccount) <= 2147483647
    ? Number(rawAccount) : null
  const invalidAccount = rawAccount !== undefined && account === null
  const newer = cursor(props.searchParams?.posterior)
  const older = cursor(props.searchParams?.anterior)
  const audit = await hasGlobalCapability(req, 'audit.read')
  const data = audit && !invalidAccount ? await readAccessAudit(req, account, newer ?? older, newer !== null) : null

  function pageLink(direction: 'anterior' | 'posterior', id: string) {
    const params = new URLSearchParams({ [direction]: id })
    if (account) params.set('cuenta', String(account))
    return `${path}?${params}`
  }

  return <DefaultTemplate {...props} {...props.initPageResult}>
    <main className="illapa-settings">
      <header><h1>Auditoría de accesos</h1>
        <p>Cambios registrados en cuentas, roles, accesos por sitio, permisos globales y la web de cada sitio.</p></header>
      {data && <section className="illapa-settings__group" aria-labelledby="auditoria-accesos">
        <h2 id="auditoria-accesos">Cambios recientes de acceso</h2>
        {account && <p>Historial de la cuenta #{account}. <Link href={path}>Ver todos los cambios</Link></p>}
        {data.events.length ? <>
          <ul>{data.events.map(event => {
            const date = new Date(event.occurred_at)
            const web = frontendUrlChange(event)
            const basePath = frontendBasePathChange(event)
            return <li key={event.id}>
              <strong>{event.operation === 'INSERT' ? 'Alta' : event.operation === 'DELETE' ? 'Revocación' : 'Cambio'}</strong>
              {' de '}<span>{auditEntityLabel(event.entity)} #{event.record_id}</span>
              {event.account_changes.length > 0 && ` (${event.account_changes.join(', ')})`}
              <dl>
                <dt>Actor</dt><dd>{event.actor_email ?? (event.actor_id ? `Cuenta #${event.actor_id}` : 'Operación de sistema')}</dd>
                <dt>Fecha</dt><dd><time dateTime={date.toISOString()}>{dateFormat.format(date)} UTC</time></dd>
                {event.target_id && <><dt>Cuenta afectada</dt><dd>{event.target_email ?? `Cuenta #${event.target_id}`}</dd></>}
                {event.site_id && <><dt>Sitio</dt><dd>{event.site_name ?? event.site_key ?? `Sitio #${event.site_id}`}</dd></>}
                {web && <><dt>URL anterior</dt><dd>{web.previous}</dd><dt>URL nueva</dt><dd>{web.next}</dd></>}
                {basePath && <><dt>Ruta base anterior</dt><dd>{basePath.previous}</dd><dt>Ruta base nueva</dt><dd>{basePath.next}</dd></>}
                {event.previous_role_name && <><dt>Rol anterior</dt><dd>{event.previous_role_name}</dd></>}
                {event.role_name && <><dt>Rol</dt><dd>{event.role_name}</dd></>}
              </dl>
            </li>
          })}</ul>
          {(data.older || data.newer) && <nav aria-label="Paginación de auditoría">
            <ul>
              {data.newer && <li><Link href={pageLink('posterior', data.events[0].id)}>Cambios más recientes</Link></li>}
              {data.older && <li><Link href={pageLink('anterior', data.events[data.events.length - 1].id)}>Cambios más antiguos</Link></li>}
            </ul>
          </nav>}
        </> : <p>Por ahora no hay cambios registrados en esta vista.</p>}
      </section>}
      {!audit && <p role="alert">No tiene acceso a la auditoría de accesos. Requiere el permiso global de auditoría.</p>}
      {audit && invalidAccount && <p role="alert">El identificador de cuenta no es válido. <Link href={path}>Ver todos los cambios</Link></p>}
    </main>
  </DefaultTemplate>
}
