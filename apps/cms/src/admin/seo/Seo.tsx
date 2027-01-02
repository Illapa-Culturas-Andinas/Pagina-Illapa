import type { Seo } from '@platform/contracts/client'
import Link from 'next/link'
import type { AdminViewServerProps, PayloadRequest } from 'payload'
import { Suspense, type ReactNode } from 'react'
import type { Site } from '../../payload-types'
import { apiPublicUrl } from '../../shared/platform'
import { pathsInUse } from '../../collections/redirects/import'
import { redirectSource } from '../../shared/paths'
import { seoSite } from '../../shared/seo'
import { panelDate, panelSession, PanelView } from '../shared/PanelView'
import { crawlChecks, type CrawlIssues } from './crawl'
import { Figures } from './Figures'
import { numberFormat } from './format'
import { LoadCrawl } from './LoadCrawl'
import { FixMissing } from './Missing'
import { seoMessagesFor, type SeoMessages } from './messages'
import { type Days, periods, readOverview } from './overview'
import { Speed } from './Speed'
import { Trend } from './Trend'

type Overview = Seo['SeoOverview']
type Row = Seo['SeoRow']
type ToolState = keyof SeoMessages['states']
type Context = { req: PayloadRequest; site: Site; language: string; text: SeoMessages; isAdmin: boolean }

/** Cómo encuentra la gente el sitio activo (buscadores, IA, visitas), su velocidad y sus fallos técnicos. */
export async function SeoView(props: AdminViewServerProps) {
  const session = panelSession(props)
  const { req, language, isAdmin } = session
  const text = seoMessagesFor(language)
  const site = await seoSite(req)
  const asked = Number(props.searchParams?.days)
  const days = periods.find(period => period === asked) ?? 28
  const context = site && { req, site, language, text, isAdmin }
  return (
    <PanelView view={props} className="cms-inquiries cms-uses cms-results" title={session.text.results}>
      {context ? (
        <>
          <p className="cms-inquiries__lead">
            {text.lead(context.site.name)}{' '}
            <Link prefetch={false} href="/admin/mejorar-seo">
              {session.text.improve}
            </Link>
          </p>
          <nav className="cms-uses__periods" aria-label={text.period}>
            {periods.map(period => (
              <Link
                key={period}
                prefetch={false}
                href={`/admin/seo?days=${period}`}
                aria-current={period === days ? 'true' : undefined}
              >
                {text.days[period]}
              </Link>
            ))}
          </nav>
          <Suspense key={`${context.site.id} ${days}`} fallback={<p role="status">{text.loading}</p>}>
            <Results context={context} days={days} />
          </Suspense>
          <MissingPaths context={context} />
          <Review context={context} />
        </>
      ) : (
        <p>{text.needsSite}</p>
      )}
    </PanelView>
  )
}

async function Results({ context, days }: { context: Context; days: Days }) {
  const { req, site, language, text } = context
  const overview = await readOverview(req.user!, site, days, 40_000)
  if (typeof overview === 'string') return <p>{overview === 'off' ? text.apiOff : text.apiError}</p>
  const { search, ai, analytics, behavior, range } = overview
  const day = new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' })
  const number = numberFormat(language, 1)
  const edit = await editLinks(context, [
    ...(search.state === 'ok' ? search.pages : []),
    ...(ai.state === 'ok' ? ai.pages : []),
  ])
  const measured = [search, ai, analytics].some(({ state }) => state === 'ok')
  const apiUrl = apiPublicUrl()
  return (
    <>
      <Tools context={context} overview={overview} />
      {measured && (
        <section>
          <h2>{text.days[days]}</h2>
          <p>
            {text.measuring} <strong>{addressOf(site)}</strong>.{' '}
            {text.range(day.format(new Date(range.from)), day.format(new Date(range.to)))}
          </p>
          <Figures overview={overview} language={language} />
          {search.state === 'ok' && <Trend days={search.days} language={language} />}
        </section>
      )}
      {search.state === 'ok' && (
        <>
          <Section title={text.nearly} lead={text.nearlyLead}>
            <Rows rows={search.nearly} name={text.query} context={context} />
          </Section>
          <Section title={text.queries}>
            <Rows rows={search.queries} name={text.query} context={context} />
          </Section>
          <Section title={text.pages}>
            <Rows rows={search.pages} name={text.page} context={context} edit={edit} />
          </Section>
        </>
      )}
      {(ai.state === 'ok' || analytics.state === 'ok') && (
        <Section title={text.ai} lead={text.aiLead}>
          {ai.state === 'ok' && (
            <>
              <h3>{text.aiPages}</h3>
              <Rows rows={ai.pages} name={text.page} context={context} edit={edit} plain />
            </>
          )}
          {analytics.state === 'ok' && (
            <>
              <h3>{text.aiVisits}</h3>
              <Sources rows={analytics.assistants} name={text.assistant} context={context} none={text.aiNone} />
            </>
          )}
        </Section>
      )}
      {analytics.state === 'ok' && (
        <Section title={text.channels}>
          <Sources rows={analytics.channels} name={text.channel} context={context} none={text.noData} />
        </Section>
      )}
      {behavior.state === 'ok' && (
        <Section title={text.behavior} lead={text.behaviorLead(behavior.days)}>
          <ul className="cms-results__figures">
            <li>
              <strong>{number.format(behavior.sessions)}</strong>
              <span>{text.visits}</span>
            </li>
            {(['scrollDepth', 'deadClicks', 'rageClicks', 'quickBacks', 'scriptErrors'] as const).map(name => {
              const value = behavior[name]
              return (
                value !== null && (
                  <li key={name}>
                    <strong>{number.format(value)} %</strong>
                    <span>{text.behaviorNames[name]}</span>
                  </li>
                )
              )
            })}
          </ul>
        </Section>
      )}
      {overview.speed && apiUrl && (
        <Section title={text.speed} lead={text.speedLead}>
          <Speed key={site.id} apiUrl={apiUrl} siteUrl={addressOf(site)} language={language} />
        </Section>
      )}
    </>
  )
}

function Section({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {lead && <p>{lead}</p>}
      {children}
    </section>
  )
}

/** Búsquedas o páginas con sus cifras. `plain`: sin puesto, que la IA de Google no da. */
function Rows({
  rows,
  name,
  context: { language, text },
  edit,
  plain,
}: {
  rows: Row[]
  name: string
  context: Context
  edit?: Map<string, number>
  plain?: boolean
}) {
  if (!rows.length) return <p>{text.noData}</p>
  const number = numberFormat(language)
  const decimal = numberFormat(language, 1)
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 })
  return (
    <div className="cms-uses__table">
      <table>
        <thead>
          <tr>
            <th scope="col">{name}</th>
            <th scope="col">{text.clicks}</th>
            <th scope="col">{text.impressions}</th>
            <th scope="col">{text.ctr}</th>
            {!plain && <th scope="col">{text.position}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.key}>
              <td>{edit ? <Address url={row.key} edit={edit} text={text} /> : row.key}</td>
              <td>{number.format(row.clicks)}</td>
              <td>{number.format(row.impressions)}</td>
              <td>{percent.format(row.ctr)}</td>
              {!plain && <td>{decimal.format(row.position)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Una página por su ruta, con el enlace para editarla si está en el CMS. */
function Address({ url, edit, text }: { url: string; edit: Map<string, number>; text: SeoMessages }) {
  const id = edit.get(url)
  return (
    <>
      <a href={url} target="_blank" rel="noopener noreferrer">
        {URL.canParse(url) ? new URL(url).pathname : url}
      </a>
      {id !== undefined && (
        <>
          {' '}
          <Link prefetch={false} className="cms-results__edit" href={`/admin/collections/pages/${id}`}>
            {text.edit}
          </Link>
        </>
      )}
    </>
  )
}

function Sources({
  rows,
  name,
  none,
  context: { language, text },
}: {
  rows: Seo['SeoSource'][]
  name: string
  none: string
  context: Context
}) {
  if (!rows.length) return <p>{none}</p>
  const number = numberFormat(language)
  return (
    <div className="cms-uses__table">
      <table>
        <thead>
          <tr>
            <th scope="col">{name}</th>
            <th scope="col">{text.visits}</th>
            <th scope="col">{text.keyEvents}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.name}>
              <td>{row.name}</td>
              <td>{number.format(row.sessions)}</td>
              <td>{number.format(row.keyEvents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Cada herramienta con su estado, qué falta para conectarla y el enlace para abrirla. */
async function Tools({ context, overview }: { context: Context; overview: Overview }) {
  const { site, text, isAdmin } = context
  const { searchConsole, analyticsProperty, tagManager, clarity } = site.measurement ?? {}
  const loaded = await latestCrawls(context, 1)
  const open = (base: string, value: string | null | undefined) =>
    value ? base + encodeURIComponent(value) : undefined
  const tools: [keyof SeoMessages['toolNames'], ToolState, string][] = [
    [
      'searchConsole',
      overview.search.state,
      open('https://search.google.com/search-console?resource_id=', searchConsole) ??
        'https://search.google.com/search-console',
    ],
    [
      'analytics',
      overview.analytics.state,
      open('https://analytics.google.com/analytics/web/#/p', analyticsProperty) ?? 'https://analytics.google.com/',
    ],
    ['tagManager', tagManager ? 'ok' : 'unset', 'https://tagmanager.google.com/'],
    [
      'clarity',
      overview.behavior.state,
      open('https://clarity.microsoft.com/projects/view/', clarity) ?? 'https://clarity.microsoft.com/projects',
    ],
    [
      'speed',
      overview.speed ? 'ok' : 'off',
      `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(addressOf(site))}`,
    ],
    ['crawl', loaded.length ? 'ok' : 'never', 'https://www.screamingfrog.co.uk/seo-spider/'],
  ]
  const more: [keyof SeoMessages['moreTools'], string][] = [
    ['rich', `https://search.google.com/test/rich-results?url=${encodeURIComponent(addressOf(site))}`],
    ['bing', 'https://www.bing.com/webmasters'],
    ['trends', 'https://trends.google.com/trends/'],
    ['business', 'https://business.google.com/locations'],
  ]
  const ready = tools.every(([, state]) => state === 'ok')
  return (
    <details className="cms-results__tools" open={!ready}>
      <summary>
        {text.tools}: {tools.filter(([, state]) => state === 'ok').length}/{tools.length}
      </summary>
      <ul>
        {tools.map(([name, state, url]) => (
          <li key={name} data-state={state}>
            <strong>{text.toolNames[name]}</strong>
            <span>{text.toolUses[name]}</span>
            <span className={`cms-status${state === 'ok' ? ' cms-status--published' : ''}`}>{text.states[state]}</span>
            {isAdmin && state !== 'ok' && <small>{text.help[state]}</small>}
            <span>
              <a href={url} target="_blank" rel="noopener noreferrer">
                {text.open}
              </a>
              {isAdmin && (state === 'unset' || state === 'denied') && (
                <Link prefetch={false} href={`/admin/collections/sites/${site.id}`}>
                  {text.configure}
                </Link>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p>
        {text.more}:{' '}
        {more.map(([name, url], index) => (
          <span key={name}>
            {index > 0 && ' · '}
            <a href={url} target="_blank" rel="noopener noreferrer">
              {text.moreTools[name]}
            </a>
          </span>
        ))}
      </p>
    </details>
  )
}

/** Las direcciones que se piden y no existen, de la más pedida a la menos, salvo las que ya se resolvieron. */
async function MissingPaths({ context }: { context: Context }) {
  const { req, site, language, text } = context
  const query = { req, overrideAccess: false, depth: 0 } as const
  const own = { site: { equals: site.id } }
  const { docs } = await req.payload.find({
    collection: 'missing-paths',
    ...query,
    limit: 100,
    sort: ['-hits', '-updatedAt'],
    where: own,
  })
  const paths = docs.map(({ path }) => path)
  const [used, moved] = await Promise.all([
    pathsInUse(req, site.id, paths),
    req.payload.find({
      collection: 'redirects',
      ...query,
      pagination: false,
      select: { from: true },
      where: { and: [own, { from: { in: paths } }] },
    }),
  ])
  const solved = new Set([...used, ...moved.docs.map(({ from }) => from)])
  const open = docs.filter(({ path }) => !solved.has(path)).slice(0, 20)
  const number = numberFormat(language)
  const date = panelDate(language)
  return (
    <Section title={text.missing} lead={open.length ? text.missingLead : text.missingNone}>
      {open.length > 0 && (
        <div className="cms-uses__table cms-results__missing">
          <table>
            <thead>
              <tr>
                <th scope="col">{text.missingPath}</th>
                <th scope="col">{text.missingHits}</th>
                <th scope="col">{text.missingLast}</th>
                <th scope="col">{text.missingFix}</th>
              </tr>
            </thead>
            <tbody>
              {open.map(({ id, path, hits, updatedAt }) => (
                <tr key={id}>
                  <td>{path}</td>
                  <td>{number.format(hits)}</td>
                  <td>{date.format(new Date(updatedAt))}</td>
                  <td>
                    <FixMissing id={id} site={site.id} from={path} language={language} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}

/** La última revisión de Screaming Frog, comparada con la anterior. */
async function Review({ context }: { context: Context }) {
  const { site, language, text } = context
  const [last, before] = await latestCrawls(context, 2)
  const issues = (last?.issues ?? {}) as CrawlIssues
  const previous = before?.issues as CrawlIssues | undefined
  const found = crawlChecks.filter(check => issues[check])
  const edit = await editLinks(
    context,
    found.flatMap(check => issues[check]!.urls.map(key => ({ key }))),
  )
  const hosts = [site.url, site.measurement?.address].flatMap(url =>
    url && URL.canParse(url) ? [new URL(url).hostname.replace(/^www\./, '')] : [],
  )
  return (
    <Section title={text.crawl} lead={text.crawlLead}>
      <details className="cms-guide">
        <summary>{text.crawlHowTitle}</summary>
        <ol>
          {text.crawlHow.map(step => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </details>
      <LoadCrawl key={site.id} site={site.id} hosts={hosts} language={language} />
      {last && (
        <>
          <p>
            {text.crawlDone(panelDate(language).format(new Date(last.createdAt)), last.pages)}{' '}
            {!found.length && text.crawlClean}
          </p>
          {found.map(check => {
            const { count, urls } = issues[check]!
            const old = previous && (previous[check]?.count ?? 0)
            return (
              <details key={check} className="cms-results__issue">
                <summary>
                  <strong>{count}</strong> {text.crawlChecks[check]}
                  {old !== undefined && <small>{old === count ? text.noChange : `${text.before} ${old}`}</small>}
                </summary>
                <ul>
                  {urls.map(url => (
                    <li key={url}>
                      <Address url={url} edit={edit} text={text} />
                    </li>
                  ))}
                </ul>
                {count > urls.length && <p>{text.crawlFirst(urls.length, count)}</p>}
              </details>
            )
          })}
        </>
      )}
    </Section>
  )
}

async function latestCrawls({ req, site }: Context, limit: number) {
  const { docs } = await req.payload.find({
    collection: 'crawls',
    req,
    overrideAccess: false,
    depth: 0,
    limit,
    sort: '-createdAt',
    where: { site: { equals: site.id } },
  })
  return docs
}

const pathOf = (url: string) => (URL.canParse(url) ? redirectSource(new URL(url).pathname) : null)

/** La dirección cuyos resultados se ven: la de la web o, hasta que se lance, la de la anterior. */
const addressOf = ({ url, measurement }: Site) => measurement?.address || url

/** De estas direcciones, las que son páginas del sitio en el CMS, con su identificador. */
async function editLinks({ req, site }: Context, rows: { key: string }[]): Promise<Map<string, number>> {
  // El CMS guarda la ruta sin la carpeta en la que se publica el sitio (/es/).
  const folder = pathOf(addressOf(site))?.replace(/\/$/, '') ?? ''
  const paths = new Map(
    rows.flatMap(({ key }) => {
      const path = pathOf(key)
      if (!path || !(path === folder || path.startsWith(`${folder}/`))) return []
      return [[key, path.slice(folder.length) || '/'] as const]
    }),
  )
  if (!paths.size) return new Map()
  const { docs } = await req.payload.find({
    collection: 'pages',
    req,
    overrideAccess: false,
    depth: 0,
    pagination: false,
    select: { path: true },
    where: { and: [{ site: { equals: site.id } }, { path: { in: [...new Set(paths.values())] } }] },
  })
  const ids = new Map(docs.map(({ path, id }) => [path, id]))
  return new Map([...paths].flatMap(([url, path]) => (ids.has(path) ? [[url, ids.get(path)!] as const] : [])))
}
