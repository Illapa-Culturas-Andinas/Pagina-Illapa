import type { AdminViewServerProps } from 'payload'
import { loadClaims } from '../../claims/index'
import { messagesFor } from '../shared/messages'
import { activeAdminSite, PanelLink, panelDate, panelSession, PanelView, RemoteList } from '../shared/PanelView'
import { ClaimAnswer } from './ClaimAnswer'

/** Libro de reclamaciones: las hojas recibidas, con su número, y la respuesta a cada una. */
export async function ClaimsView(props: AdminViewServerProps) {
  const { language, text, isAdmin } = panelSession(props)
  const site = await activeAdminSite(props)
  const items = isAdmin ? await loadClaims(site?.siteId) : []
  const date = panelDate(language)
  return (
    <PanelView view={props} className="cms-inquiries">
      <h1>{text.claims}</h1>
      <p className="cms-inquiries__lead">{text.claimsLead}</p>
      <RemoteList
        items={items}
        allowed={isAdmin}
        text={{
          denied: text.claimsDenied,
          off: text.inquiriesOff,
          error: text.inquiriesError,
          empty: text.claimsEmpty,
        }}
      >
        {list =>
          list.map(({ id, number, createdAt, claim, response, respondedAt, mail }) => (
            <li key={id}>
              <header>
                <strong>
                  N.º {number} · {claim.kind === 'claim' ? text.claimKindClaim : text.claimKindComplaint}
                </strong>
                <span>{claim.siteId}</span>
                <span className={response ? undefined : 'cms-claims__open'}>
                  {response ? text.claimAnswered : text.claimOpen}
                </span>
                <time dateTime={createdAt}>{date.format(new Date(createdAt))}</time>
              </header>
              <dl className="cms-claims__data">
                <dt>{text.claimConsumer}</dt>
                <dd>
                  {claim.firstName} {claim.lastName} · {claim.documentType.toUpperCase()} {claim.documentNumber}
                  {claim.guardian ? ` · ${claim.guardian}` : ''}
                  <br />
                  <a href={`mailto:${claim.email}`}>{claim.email}</a> · {claim.phone} · {claim.address}
                </dd>
                <dt>{text.claimService}</dt>
                <dd>
                  {claim.service}
                  {claim.amount ? ` · ${claim.amount}` : ''}
                  {claim.tripDate ? ` · ${claim.tripDate}` : ''}
                </dd>
                <dt>{text.claimDetail}</dt>
                <dd>{claim.detail}</dd>
                <dt>{text.claimRequest}</dt>
                <dd>{claim.request}</dd>
                {response && (
                  <>
                    <dt>
                      {text.claimResponse}
                      {respondedAt ? ` (${date.format(new Date(respondedAt))})` : ''}
                    </dt>
                    <dd>{response}</dd>
                  </>
                )}
              </dl>
              <footer>
                {mail !== 'sent' && <p>{mail === 'failed' ? text.claimMailFailed : text.claimMailPending}</p>}
                {!response && (
                  <ClaimAnswer
                    id={id}
                    text={{
                      claimAnswer: text.claimAnswer,
                      claimAnswerHelp: text.claimAnswerHelp,
                      claimAnswerSend: text.claimAnswerSend,
                      claimAnswerFailed: text.claimAnswerFailed,
                      no: text.no,
                    }}
                  />
                )}
              </footer>
            </li>
          ))
        }
      </RemoteList>
    </PanelView>
  )
}

/** Enlace en la navegación, solo para administradores. */
export function ClaimsLink({ user, i18n }: { user?: { role?: string } | null; i18n?: { language?: string } }) {
  if (user?.role !== 'admin') return null
  return <PanelLink href="/admin/reclamaciones">{messagesFor(i18n?.language).claims}</PanelLink>
}
