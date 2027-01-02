import { createSign } from 'node:crypto'
import type { Seo } from '@platform/contracts/client'
import type { SeoConfig } from '../../core/config.js'
import type { Upstream } from '../../core/upstream.js'
import { hostsOf, pagePattern, type Period, type ReadGrant, safeNumber } from './seo.policy.js'

type Json = Pick<Upstream, 'json'>
type Row = Seo['SeoRow']
type Visits = Seo['SeoVisits']

const tokenUrl = 'https://oauth2.googleapis.com/token'
/** Solo lectura: con este permiso no se puede cambiar nada en ninguna de las dos herramientas. */
const scope = 'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly'
const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** Permiso de Google para la cuenta de servicio. Dura una hora, vive en memoria y se renueva solo. */
export class GoogleAccess {
  private current?: { token: string; until: number }
  private pending?: Promise<string>

  constructor(
    private readonly account: NonNullable<SeoConfig['google']>,
    private readonly upstream: Json,
    private readonly now: () => number = Date.now,
  ) {}

  async headers(): Promise<Record<string, string>> {
    return { Authorization: `Bearer ${await this.token()}` }
  }

  private token(): Promise<string> {
    if (this.current && this.current.until > this.now()) return Promise.resolve(this.current.token)
    this.pending ??= this.ask().finally(() => (this.pending = undefined))
    return this.pending
  }

  private async ask(): Promise<string> {
    const issued = Math.floor(this.now() / 1000)
    const claims = { iss: this.account.email, scope, aud: tokenUrl, iat: issued, exp: issued + 3600 }
    const content = `${encoded({ alg: 'RS256', typ: 'JWT' })}.${encoded(claims)}`
    const signature = createSign('RSA-SHA256').update(content).sign(this.account.privateKey, 'base64url')
    const reply = (await this.upstream.json(
      tokenUrl,
      {},
      { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${content}.${signature}` },
    )) as { access_token?: string; expires_in?: number }
    if (!reply?.access_token) throw new Error('google token')
    this.current = { token: reply.access_token, until: this.now() + (safeNumber(reply.expires_in) - 120) * 1000 }
    return reply.access_token
  }
}

interface SearchRow {
  keys?: string[]
  clicks?: number
  impressions?: number
  ctr?: number
  position?: number
}

const metrics = (row: SearchRow | undefined) => ({
  clicks: safeNumber(row?.clicks),
  impressions: safeNumber(row?.impressions),
  ctr: safeNumber(row?.ctr),
  position: safeNumber(row?.position),
})
const keyed = (rows: SearchRow[]): Row[] => rows.map(row => ({ key: row.keys?.[0] ?? '', ...metrics(row) }))
const reach = (row: SearchRow | undefined) => ({
  clicks: safeNumber(row?.clicks),
  impressions: safeNumber(row?.impressions),
})

/** Google Search Console: la búsqueda web y las respuestas con IA de Google. */
export class SearchConsole {
  constructor(
    private readonly access: GoogleAccess,
    private readonly upstream: Json,
  ) {}

  async search(grant: ReadGrant, period: Period): Promise<Seo['SeoSearch']> {
    const ask = (body: object, when = period.current) => this.query(grant, { ...when, ...body })
    const [[total], [before], days, queries, pages] = await Promise.all([
      ask({}),
      ask({}, period.previous),
      ask({ dimensions: ['date'] }),
      ask({ dimensions: ['query'], rowLimit: 500 }),
      ask({ dimensions: ['page'], rowLimit: 10 }),
    ])
    const found = keyed(queries)
    return {
      state: 'ok',
      totals: metrics(total),
      previous: metrics(before),
      days: days.map(row => ({ date: row.keys?.[0] ?? '', ...reach(row) })),
      queries: found.slice(0, 10),
      pages: keyed(pages),
      nearly: found
        .filter(row => row.position >= 5 && row.position <= 20)
        .sort((a, b) => b.impressions - a.impressions)
        .slice(0, 10),
    }
  }

  async ai(grant: ReadGrant, period: Period): Promise<Seo['SeoAi']> {
    const ask = (body: object, when = period.current) => this.query(grant, { ...when, ...body, scope: 'generativeAi' })
    const [[total], [before], pages] = await Promise.all([
      ask({}),
      ask({}, period.previous),
      ask({ dimensions: ['page'], rowLimit: 10 }),
    ])
    return { state: 'ok', totals: reach(total), previous: reach(before), pages: keyed(pages) }
  }

  private async query(
    grant: ReadGrant,
    { from, to, ...body }: Period['current'] & Record<string, unknown>,
  ): Promise<SearchRow[]> {
    const property = encodeURIComponent(grant.searchConsole!)
    const filter = { dimension: 'page', operator: 'includingRegex', expression: pagePattern(grant.measured) }
    const reply = (await this.upstream.json(
      `https://searchconsole.googleapis.com/webmasters/v3/sites/${property}/searchAnalytics/query`,
      await this.access.headers(),
      { startDate: from, endDate: to, type: 'web', dimensionFilterGroups: [{ filters: [filter] }], ...body },
    )) as { rows?: SearchRow[] }
    return reply?.rows ?? []
  }
}

/** Orígenes de las visitas que manda un asistente de IA. */
const assistants =
  '(^|\\.)(chatgpt\\.com|chat\\.openai\\.com|perplexity(\\.ai)?|claude\\.ai|gemini\\.google\\.com|copilot\\.(microsoft\\.)?com|deepseek\\.com|grok\\.com|meta\\.ai|you\\.com|mistral\\.ai)$'

interface Report {
  rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[]
}

/** Google Analytics 4: visitas, canales y asistentes de IA. Solo totales. */
export class Analytics {
  constructor(
    private readonly access: GoogleAccess,
    private readonly upstream: Json,
  ) {}

  async visits(grant: ReadGrant, { current, previous }: Period): Promise<Seo['SeoAnalytics']> {
    const { hosts, path } = hostsOf(grant.measured)
    const mine: object[] = [{ filter: { fieldName: 'hostName', inListFilter: { values: hosts } } }]
    if (path) mine.push({ filter: { fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: path } } })
    const report = (names: string[], extra: object = {}, filters: object[] = []) => ({
      dateRanges: [{ startDate: current.from, endDate: current.to, name: 'current' }],
      metrics: names.map(name => ({ name })),
      dimensionFilter: { andGroup: { expressions: [...mine, ...filters] } },
      ...extra,
    })
    const totals = ['sessions', 'totalUsers', 'keyEvents']
    const bySource = (dimension: string) => ({
      dimensions: [{ name: dimension }],
      orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
      limit: 10,
    })
    const fromAssistant = {
      filter: {
        fieldName: 'sessionSource',
        stringFilter: { matchType: 'PARTIAL_REGEXP', value: assistants, caseSensitive: false },
      },
    }
    const reply = (await this.upstream.json(
      `https://analyticsdata.googleapis.com/v1beta/properties/${grant.analytics}:batchRunReports`,
      await this.access.headers(),
      {
        requests: [
          report(totals),
          report(totals, { dateRanges: [{ startDate: previous.from, endDate: previous.to, name: 'previous' }] }),
          report(['sessions', 'keyEvents'], bySource('sessionDefaultChannelGroup')),
          report(['sessions', 'keyEvents'], bySource('sessionSource'), [fromAssistant]),
        ],
      },
    )) as { reports?: Report[] }
    if (reply?.reports?.length !== 4) throw new Error('analytics reports')
    const [now, before, channels, sources] = reply.reports as [Report, Report, Report, Report]
    const visits = ({ rows }: Report): Visits => {
      const [sessions, users, keyEvents] = (rows?.[0]?.metricValues ?? []).map(({ value }) => safeNumber(value))
      return { sessions: sessions ?? 0, users: users ?? 0, keyEvents: keyEvents ?? 0 }
    }
    const list = ({ rows }: Report) =>
      (rows ?? []).map(row => ({
        name: row.dimensionValues?.[0]?.value ?? '',
        sessions: safeNumber(row.metricValues?.[0]?.value),
        keyEvents: safeNumber(row.metricValues?.[1]?.value),
      }))
    return {
      state: 'ok',
      totals: visits(now),
      previous: visits(before),
      channels: list(channels),
      assistants: list(sources),
    }
  }
}
