import { DefaultTemplate } from '@payloadcms/next/templates'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import { activeSiteCookie } from '../access/activeSite'
import { messagesFor } from './messages'

type Item = { id: string; siteId: string; name: string; email: string; message: string; createdAt: string }

/** Consultas recibidas por el formulario de la web. Las guarda la API (su propia base de
 * datos); el CMS solo las lee, con el token que comparten, y solo para administradores. */
async function load(siteId?: string): Promise<Item[] | 'off' | 'error'> {
  const base = process.env.INQUIRY_API_URL, token = process.env.INQUIRY_ADMIN_TOKEN
  if (!base || !token) return 'off'
  try {
    const response = await fetch(`${base.replace(/\/+$/, '')}/v1/inquiries?limit=100${siteId ? `&siteId=${siteId}` : ''}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(6000) })
    return response.ok ? (await response.json() as { items: Item[] }).items : 'error'
  } catch { return 'error' }
}

export async function InquiriesView(props: AdminViewServerProps) {
  const { initPageResult, params, searchParams } = props
  const { req, permissions, visibleEntities, locale } = initPageResult
  if (!req.user) redirect('/admin/login')
  const language = req.i18n.language, text = messagesFor(language)
  const isAdmin = (req.user as { role?: string }).role === 'admin'
  const chosen = Number((await cookies()).get(activeSiteCookie)?.value) || null
  const site = isAdmin && chosen ? await req.payload.findByID({ collection: 'sites', id: chosen, overrideAccess: true, depth: 0, disableErrors: true }) : null
  const items = isAdmin ? await load(site?.siteId) : []
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' })
  return <DefaultTemplate i18n={req.i18n} locale={locale} params={params} payload={req.payload} permissions={permissions} searchParams={searchParams} user={req.user} visibleEntities={visibleEntities}>
    <div className="illapa-inquiries gutter--left gutter--right">
      <h1>{text.inquiries}</h1>
      <p className="illapa-inquiries__lead">{site ? `${text.inquiriesOf} ${site.name}.` : text.inquiriesAll}</p>
      {!isAdmin ? <p>{text.inquiriesDenied}</p>
        : items === 'off' ? <p>{text.inquiriesOff}</p>
        : items === 'error' ? <p role="alert">{text.inquiriesError}</p>
        : !items.length ? <p>{text.inquiriesEmpty}</p>
        : <ul className="illapa-inquiries__list">{items.map(item => <li key={item.id}>
          <header><strong>{item.name}</strong><a href={`mailto:${item.email}`}>{item.email}</a><span>{item.siteId}</span><time dateTime={item.createdAt}>{date.format(new Date(item.createdAt))}</time></header>
          <p>{item.message}</p>
        </li>)}</ul>}
    </div>
  </DefaultTemplate>
}

/** Enlace en la navegación, solo para administradores. */
export function InquiriesLink({ user, i18n }: { user?: { role?: string } | null; i18n?: { language?: string } }) {
  if (user?.role !== 'admin') return null
  return <Link className="nav__link illapa-nav-link" href="/admin/consultas">{messagesFor(i18n?.language).inquiries}</Link>
}
