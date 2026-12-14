import { DefaultTemplate } from '@payloadcms/next/templates'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import { activeSiteCookie } from '../../shared/activeSite'
import { loadInquiries } from '../../inquiries/index'
import { InquiryDelete } from './InquiryDelete'
import { messagesFor } from '../shared/messages'

export async function InquiriesView(props: AdminViewServerProps) {
  const { initPageResult, params, searchParams } = props
  const { req, permissions, visibleEntities, locale } = initPageResult
  if (!req.user) redirect('/admin/login')
  const language = req.i18n.language,
    text = messagesFor(language)
  const isAdmin = (req.user as { role?: string }).role === 'admin'
  const chosen = Number((await cookies()).get(activeSiteCookie)?.value) || null
  const site =
    isAdmin && chosen
      ? await req.payload.findByID({
          collection: 'sites',
          id: chosen,
          overrideAccess: true,
          depth: 0,
          disableErrors: true,
        })
      : null
  const items = isAdmin ? await loadInquiries(site?.siteId) : []
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user}
      visibleEntities={visibleEntities}
    >
      <div className="cms-inquiries gutter--left gutter--right">
        <h1>{text.inquiries}</h1>
        <p className="cms-inquiries__lead">{site ? `${text.inquiriesOf} ${site.name}.` : text.inquiriesAll}</p>
        {!isAdmin ? (
          <p>{text.inquiriesDenied}</p>
        ) : items === 'off' ? (
          <p>{text.inquiriesOff}</p>
        ) : items === 'error' ? (
          <p role="alert">{text.inquiriesError}</p>
        ) : !items.length ? (
          <p>{text.inquiriesEmpty}</p>
        ) : (
          <ul className="cms-inquiries__list">
            {items.map(item => (
              <li key={item.id}>
                <header>
                  <strong>{item.name}</strong>
                  <a href={`mailto:${item.email}`}>{item.email}</a>
                  <span>{item.siteId}</span>
                  <time dateTime={item.createdAt}>{date.format(new Date(item.createdAt))}</time>
                </header>
                <p>{item.message}</p>
                <footer>
                  <InquiryDelete
                    id={item.id}
                    text={{
                      remove: text.remove,
                      removeConfirm: text.removeConfirm,
                      yes: text.yes,
                      no: text.no,
                      removeFailed: text.removeFailed,
                    }}
                  />
                </footer>
              </li>
            ))}
          </ul>
        )}
      </div>
    </DefaultTemplate>
  )
}

/** Enlace en la navegación, solo para administradores. */
export function InquiriesLink({ user, i18n }: { user?: { role?: string } | null; i18n?: { language?: string } }) {
  if (user?.role !== 'admin') return null
  return (
    <Link className="nav__link cms-nav-link" href="/admin/consultas">
      {messagesFor(i18n?.language).inquiries}
    </Link>
  )
}
