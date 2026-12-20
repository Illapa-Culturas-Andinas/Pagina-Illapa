import type { AdminViewServerProps } from 'payload'
import { loadInquiries } from '../../inquiries/index'
import { InquiryDelete } from './InquiryDelete'
import { messagesFor } from '../shared/messages'
import { activeAdminSite, PanelLink, panelDate, panelSession, PanelView, RemoteList } from '../shared/PanelView'

export async function InquiriesView(props: AdminViewServerProps) {
  const { language, text, isAdmin } = panelSession(props)
  const site = await activeAdminSite(props)
  const items = isAdmin ? await loadInquiries(site?.siteId) : []
  const date = panelDate(language)
  return (
    <PanelView view={props} className="cms-inquiries">
      <h1>{text.inquiries}</h1>
      <p className="cms-inquiries__lead">{site ? `${text.inquiriesOf} ${site.name}.` : text.inquiriesAll}</p>
      <RemoteList
        items={items}
        allowed={isAdmin}
        text={{
          denied: text.inquiriesDenied,
          off: text.inquiriesOff,
          error: text.inquiriesError,
          empty: text.inquiriesEmpty,
        }}
      >
        {list =>
          list.map(item => (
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
          ))
        }
      </RemoteList>
    </PanelView>
  )
}

/** Enlace en la navegación, solo para administradores. */
export function InquiriesLink({ user, i18n }: { user?: { role?: string } | null; i18n?: { language?: string } }) {
  if (user?.role !== 'admin') return null
  return <PanelLink href="/admin/consultas">{messagesFor(i18n?.language).inquiries}</PanelLink>
}
