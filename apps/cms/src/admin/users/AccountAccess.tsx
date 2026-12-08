import Link from 'next/link'
import type { UIFieldServerProps } from 'payload'
import { globalCapabilities } from '../../access/permissions'

export async function AccountAccess({ req, data }: UIFieldServerProps) {
  const id = data.id
  if (typeof id !== 'number' || !Number.isInteger(id)) return null
  const capabilities = await globalCapabilities(req)
  const manageAccess = capabilities.includes('memberships.manage')
  const audit = capabilities.includes('audit.read')
  if (!manageAccess && !audit) return null

  const account = await req.payload.findByID({ collection: 'users', id, req, overrideAccess: false,
    disableErrors: true, depth: 0, select: { email: true } })
  if (!account) return null
  const filter = new URLSearchParams({ 'where[user][equals]': String(id) })
  const query = new URLSearchParams({ email: account.email })

  return <nav aria-label="Accesos de la cuenta">
    <ul>
      {manageAccess && <>
        <li><Link href={`/admin/collections/site-memberships?${filter}`}>Accesos por sitio</Link></li>
        <li><Link href={`/admin/collections/global-grants?${filter}`}>Permisos globales</Link></li>
      </>}
      {audit && <>
        <li><Link href={`/admin/personas/consulta?${query}`}>Consultar permisos efectivos</Link></li>
        <li><Link href={`/admin/personas/auditoria?cuenta=${id}`}>Historial de acceso</Link></li>
      </>}
    </ul>
  </nav>
}
