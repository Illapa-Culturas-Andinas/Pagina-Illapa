import { DefaultTemplate } from '@payloadcms/next/templates'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import { activeSiteCookie } from '../../shared/activeSite'
import { loadClaims } from '../../claims/index'
import { messagesFor } from '../shared/messages'
import { ClaimAnswer } from './ClaimAnswer'

/** Libro de reclamaciones: las hojas recibidas, con su número, y la respuesta a cada una. */
export async function ClaimsView(props: AdminViewServerProps) {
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
  const items = isAdmin ? await loadClaims(site?.siteId) : []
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
        <h1>{text.claims}</h1>
        <p className="cms-inquiries__lead">{text.claimsLead}</p>
        {!isAdmin ? (
          <p>{text.claimsDenied}</p>
        ) : items === 'off' ? (
          <p>{text.inquiriesOff}</p>
        ) : items === 'error' ? (
          <p role="alert">{text.inquiriesError}</p>
        ) : !items.length ? (
          <p>{text.claimsEmpty}</p>
        ) : (
          <ul className="cms-inquiries__list">
            {items.map(({ id, number, createdAt, claim, response, respondedAt, mail }) => (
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
            ))}
          </ul>
        )}
      </div>
    </DefaultTemplate>
  )
}

/** Enlace en la navegación, solo para administradores. */
export function ClaimsLink({ user, i18n }: { user?: { role?: string } | null; i18n?: { language?: string } }) {
  if (user?.role !== 'admin') return null
  return (
    <Link className="nav__link cms-nav-link" href="/admin/reclamaciones">
      {messagesFor(i18n?.language).claims}
    </Link>
  )
}
