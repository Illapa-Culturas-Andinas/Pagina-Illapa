import type { AdminViewServerProps } from 'payload'
import { InquiryDelete } from './InquiryDelete'
import { messagesFor } from '../shared/messages'
import { adminRecords, PanelLink, panelDate, PanelView, RemoteList } from '../shared/PanelView'

export async function InquiriesView(props: AdminViewServerProps) {
  const { language, text, isAdmin, site, apiUrl, items } = await adminRecords(props, (api, signal, siteId) =>
    api.GET('/v1/inquiries', { params: { query: { siteId, limit: 100 } }, signal }),
  )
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
              {item.source && (
                <p>
                  <strong>{item.source.tour ? text.inquiryTour : text.inquiryPage}:</strong> {item.source.title} (
                  {item.source.path})
                </p>
              )}
              <p>{item.message}</p>
              <footer>
                <InquiryDelete
                  id={item.id}
                  apiUrl={apiUrl}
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
