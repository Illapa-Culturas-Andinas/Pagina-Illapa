import { readSmtp } from '@platform/kernel/smtp'
import type { Site } from '../../payload-types'
import Link from 'next/link'
import type { AdminViewServerProps, Where } from 'payload'
import { Suspense } from 'react'
import { activeSite } from '../../shared/activeSite'
import { listFromApi, panelApi } from '../../shared/platform'
import { Icon } from '../nav/Icon'
import type { IconName } from '../nav/menu'
import { PageStatus } from '../pages/PageStatus'
import { newPageUrl, pagesUrl } from '../shared/listFilter'
import { Figures } from '../seo/Figures'
import { seoMessagesFor } from '../seo/messages'
import { readOverview } from '../seo/overview'
import { pageTypes } from '../shared/pageTypes'
import { panelDate, panelSession } from '../shared/PanelView'
import { SiteCards } from './SiteCards'

type Session = ReturnType<typeof panelSession>
const week = 7 * 24 * 60 * 60 * 1000

/** Inicio: crear lo habitual, lo que espera una acción y lo último que se tocó, del sitio activo. */
export async function Home(props: AdminViewServerProps) {
  const session = panelSession(props)
  const { req, text } = session
  const id = activeSite(req)
  const site = id
    ? await req.payload.findByID({
        collection: 'sites',
        id,
        req,
        overrideAccess: false,
        depth: 0,
        disableErrors: true,
      })
    : null
  return (
    <div className="cms-home gutter--left gutter--right">
      <header className="cms-home__header">
        <h1>
          {text.welcome}, {(req.user as { name?: string }).name ?? ''}
        </h1>
        {site && (
          <p>
            {text.dashboardLead} <strong>{site.name}</strong>.{' '}
            <a href={site.url} target="_blank" rel="noopener noreferrer">
              {text.viewSite}
            </a>
          </p>
        )}
      </header>
      {site ? <SiteHome session={session} site={site} /> : <ChooseSite session={session} />}
    </div>
  )
}

/** Sin sitio activo no se puede crear contenido: lo primero es elegir en qué mercado se trabaja. */
async function ChooseSite({ session: { req, text } }: { session: Session }) {
  const { docs } = await req.payload.find({
    collection: 'sites',
    req,
    overrideAccess: false,
    depth: 0,
    limit: 50,
    sort: 'name',
    select: { name: true, locale: true, url: true },
  })
  if (!docs.length) return <p>{text.noSites}</p>
  return (
    <section>
      <h2>{text.chooseSite}</h2>
      <p>{text.chooseSiteHelp}</p>
      <SiteCards sites={docs.map(({ id, name, locale, url }) => ({ id, name, locale, url }))} />
    </section>
  )
}

async function SiteHome({ session, site }: { session: Session; site: Site }) {
  const { req, language, text, isAdmin, managesPeople } = session
  // Una página recién abierta y aún sin título no es trabajo pendiente.
  const named: Where = { and: [{ site: { equals: site.id } }, { title: { exists: true } }] }
  const pages = (extra: Where, limit: number) =>
    req.payload.find({
      collection: 'pages',
      req,
      overrideAccess: false,
      draft: true,
      depth: 0,
      limit,
      sort: '-updatedAt',
      select: { title: true, updatedAt: true, _status: true, reviewRequested: true },
      where: { and: [named, extra] },
    })
  const [recent, drafts, review, templates] = await Promise.all([
    pages({}, 6),
    pages({ _status: { equals: 'draft' } }, 1),
    pages({ and: [{ reviewRequested: { equals: true } }, { _status: { equals: 'draft' } }] }, 5),
    req.payload.find({
      collection: 'templates',
      req,
      overrideAccess: false,
      depth: 0,
      pagination: false,
      select: { key: true },
      where: { key: { in: pageTypes.map(({ key }) => key) } },
    }),
  ])
  const available = pageTypes.filter(({ key }) => templates.docs.some(template => template.key === key))
  const date = panelDate(language)
  const rows = (docs: typeof recent.docs) => (
    <ul className="cms-home__pages">
      {docs.map(page => (
        <li key={page.id}>
          <Link prefetch={false} href={`/admin/collections/pages/${page.id}`}>
            {page.title}
          </Link>
          <PageStatus status={page._status} review={page.reviewRequested} text={text} />
          <time dateTime={page.updatedAt}>{date.format(new Date(page.updatedAt))}</time>
        </li>
      ))}
    </ul>
  )

  return (
    <>
      <section>
        <h2>{text.createTitle}</h2>
        {/* Abrir «Crear» ya guarda un borrador: ninguno de estos enlaces se precarga. */}
        <ul className="cms-home__create">
          {available.map(({ key, icon }) => (
            <li key={key}>
              <Link prefetch={false} href={newPageUrl(key)}>
                <Icon name={icon} />
                <span>
                  {text.newTemplate[key]}
                  <small>{text.newLead[key]}</small>
                </span>
              </Link>
            </li>
          ))}
          <li>
            <Link prefetch={false} href={newPageUrl()}>
              <Icon name="pages" />
              <span>
                {text.newOther}
                <small>{text.newLead.other}</small>
              </span>
            </Link>
          </li>
          <li>
            <Link prefetch={false} href="/admin/collections/media/create">
              <Icon name="image" />
              <span>
                {text.newImage}
                <small>{text.newLead.image}</small>
              </span>
            </Link>
          </li>
          {managesPeople && (
            <li>
              <Link prefetch={false} href="/admin/collections/users/create">
                <Icon name="users" />
                <span>
                  {text.newPerson}
                  <small>{text.newLead.person}</small>
                </span>
              </Link>
            </li>
          )}
        </ul>
        <Guide text={text} />
      </section>

      <Suspense fallback={null}>
        <Results session={session} site={site} />
      </Suspense>

      <section>
        <h2>{text.pendingTitle}</h2>
        <ul className="cms-home__pending">
          <Pending
            href={pagesUrl({ status: 'draft', review: true })}
            count={review.totalDocs}
            label={text.pendingReview}
          />
          <Pending href={pagesUrl({ status: 'draft' })} count={drafts.totalDocs} label={text.pendingDrafts} />
          {isAdmin && (
            <Suspense fallback={null}>
              <CustomerPending session={session} siteId={site.siteId} />
            </Suspense>
          )}
        </ul>
        {managesPeople && review.docs.length > 0 && rows(review.docs)}
      </section>

      <section>
        <h2>{text.recentPages}</h2>
        {recent.docs.length ? rows(recent.docs) : <p>{text.nothingYet}</p>}
        <p className="cms-home__more">
          <Link prefetch={false} href={pagesUrl()}>
            {text.seeAllPages}
          </Link>
        </p>
      </section>

      {managesPeople && !isAdmin && <Team session={session} />}
    </>
  )
}

/** Cómo va el sitio en Google y en las IA. Viene de otras empresas: llega después y nunca retrasa el inicio. */
async function Results({ session: { req, language, isAdmin }, site }: { session: Session; site: Site }) {
  const overview = await readOverview(req.user!, site, 28, 20_000)
  if (typeof overview === 'string') return null
  const text = seoMessagesFor(language)
  const connected = [overview.search, overview.ai, overview.analytics].some(({ state }) => state === 'ok')
  // Quien no puede conectar las herramientas no gana nada con saber que faltan.
  if (!connected && !isAdmin) return null
  return (
    <section>
      <h2>{text.homeTitle}</h2>
      {connected ? <Figures overview={overview} language={language} /> : <p>{text.homeConnect}</p>}
      <p className="cms-home__more">
        <Link prefetch={false} href="/admin/seo">
          {connected ? text.homeAll : text.configure}
        </Link>
      </p>
    </section>
  )
}

/** Qué va en cada entrada del menú, en una frase. */
function Guide({ text }: { text: Session['text'] }) {
  const entries: [IconName, string, string][] = [
    ['pages', text.pages, text.guide.pages],
    ...pageTypes.map(({ key, icon }): [IconName, string, string] => [
      icon,
      `${text.pages} › ${text.templates[key]}`,
      text.sectionLead[key],
    ]),
    ['category', text.categories, text.guide.categories],
    ['image', text.images, text.guide.media],
    ['menu', text.siteSettings, text.guide['site-settings']],
    ['template', text.templatesTitle, text.guide.templates],
    ['redirect', text.redirects, text.guide.redirects],
  ]
  return (
    <details className="cms-guide">
      <summary>{text.guideTitle}</summary>
      <dl>
        {entries.map(([icon, name, what]) => (
          <div key={icon}>
            <dt>
              <Icon name={icon} />
              {name}
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

/** Para un jefe de área: su gente, y quién no ha entrado todavía. */
async function Team({ session: { req, text } }: { session: Session }) {
  const { docs, totalDocs } = await req.payload.find({
    collection: 'users',
    req,
    overrideAccess: false,
    depth: 0,
    limit: 8,
    sort: 'name',
    where: { id: { not_equals: req.user!.id } },
    select: { name: true, email: true, role: true, emailVerifiedAt: true },
  })
  return (
    <section>
      <h2>{text.team}</h2>
      {docs.length ? (
        <ul className="cms-home__pages cms-home__team">
          {docs.map(person => (
            <li key={person.id}>
              <Link prefetch={false} href={`/admin/collections/users/${person.id}`}>
                {person.name}
              </Link>
              <span>{person.role === 'lead' ? text.lead : person.email}</span>
              {readSmtp() && !person.emailVerifiedAt && <span className="cms-status">{text.personPending}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p>{text.teamEmpty}</p>
      )}
      {totalDocs > docs.length && (
        <p className="cms-home__more">
          <Link prefetch={false} href="/admin/collections/users">
            {text.teamAll} ({totalDocs})
          </Link>
        </p>
      )}
    </section>
  )
}

function Pending({ href, count, label }: { href: string; count: number | null; label: string }) {
  return (
    <li data-empty={count === 0 ? 'true' : undefined}>
      <Link prefetch={false} href={href}>
        <strong>{count ?? '—'}</strong>
        <span>{label}</span>
      </Link>
    </li>
  )
}

/** Lo que esperan los clientes. Viene de la API, así que llega después y nunca retrasa el inicio. */
async function CustomerPending({ session: { req, text }, siteId }: { session: Session; siteId: string }) {
  const api = panelApi(req.user!)
  const [claims, inquiries, uses] = await Promise.all([
    listFromApi(api, (client, signal) =>
      client.GET('/v1/claims', { params: { query: { siteId, limit: 200 } }, signal }),
    ),
    listFromApi(api, (client, signal) =>
      client.GET('/v1/inquiries', { params: { query: { siteId, limit: 100 } }, signal }),
    ),
    listFromApi(api, async (client, signal) => {
      const { data } = await client.GET('/v1/keys/uses', { params: { query: { days: 1 } }, signal })
      return { data: data && { items: data.signals } }
    }),
  ])
  const since = new Date(new Date().getTime() - week).toISOString()
  return (
    <>
      {claims !== 'off' && (
        <Pending
          href="/admin/reclamaciones"
          count={claims === 'error' ? null : claims.filter(item => !item.response).length}
          label={text.pendingClaims}
        />
      )}
      {inquiries !== 'off' && (
        <Pending
          href="/admin/consultas"
          count={inquiries === 'error' ? null : inquiries.filter(item => item.createdAt >= since).length}
          label={text.recentInquiries}
        />
      )}
      {Array.isArray(uses) && uses.length > 0 && (
        <Pending href="/admin/uso-api" count={uses.length} label={text.signalsPending} />
      )}
    </>
  )
}
