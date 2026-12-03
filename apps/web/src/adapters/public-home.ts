import type { Locale } from '../i18n'
import type { MarketSite } from '../sites/types'

export type HomeLanguage = { siteId: string; locale: Locale; path: string }
type HomeContent = { title: string; summary: string; seo: { title: string; description: string } }
type PublicHome = {
  home: HomeContent | null
  languages: HomeLanguage[]
}
type HomeRead = { status: 'published'; home: HomeContent } | { status: 'absent' } | { status: 'failed' }

const fallback: PublicHome = { home: null, languages: [] }
const revalidate = 60
const failed: HomeRead = { status: 'failed' }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

/** Reads the fields of a published `pages` home from a `GET /public/v1/content` body. */
function toHome(value: unknown, siteId: string): HomeContent | null {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.collection !== 'pages' ||
    value.siteId !== siteId || value.pathname !== '/' || !isRecord(value.details) ||
    value.details.pageKind !== 'home' || !isRecord(value.seo)) return null
  const { title, summary, seo } = value
  if (!hasText(title) || !hasText(summary) || !isRecord(seo) || !hasText(seo.title) || !hasText(seo.description)) return null
  return { title, summary, seo: { title: seo.title, description: seo.description } }
}

function cmsOrigin() {
  const origin = new URL(process.env.CMS_BASE_URL ?? '')
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('Invalid CMS origin')
  }
  return origin
}

/** One governed read of a market's editorial root. A missing home (404) is a normal state. */
async function readHome(origin: URL, siteId: string): Promise<HomeRead> {
  try {
    const url = new URL('/public/v1/content', origin)
    url.searchParams.set('siteId', siteId)
    url.searchParams.set('pathname', '/')
    const options = () => ({ redirect: 'error' as const, signal: AbortSignal.timeout(5000) })
    let response = await fetch(url, { ...options(), next: { revalidate } })
    // Next can serve a stale cache entry while it refreshes in the background.
    // After the freshness window, wait for the CMS and fall back if it is down.
    const servedAt = Date.parse(response.headers.get('date') ?? '')
    if (Date.now() - servedAt >= revalidate * 1000) {
      response = await fetch(url, { ...options(), cache: 'no-store' })
    }
    if (response.status === 404) return { status: 'absent' }
    if (response.ok) {
      const home = toHome(await response.json(), siteId)
      if (home) return { status: 'published', home }
    }
  } catch {
    // Connection details and response bodies can contain credentials.
  }
  return failed
}

type Market = Pick<MarketSite, 'id' | 'locale' | 'legacyPrefix'>

/** `markets` are the sites whose homes are offered as languages; the caller owns that registry. */
export async function fetchPublicHome(
  site: Pick<MarketSite, 'id' | 'locale'>, pathname: string, markets: readonly Market[],
): Promise<PublicHome> {
  const index = markets.findIndex(market => market.id === site.id && market.locale === site.locale)
  let origin: URL | undefined
  try {
    origin = cmsOrigin()
  } catch {
    // The configured origin can contain credentials.
  }
  const reads = origin === undefined || index < 0 ? [] : await Promise.all(markets.map(market => readHome(origin, market.id)))
  const current = reads[index]
  if (current === undefined) {
    console.warn('[public home] CMS response unavailable for', site.id)
    return fallback
  }
  // Another market that cannot be read, or the current one failing, only removes its own language.
  const languages = markets.flatMap((market, position) => reads[position].status === 'published'
    ? [{ siteId: market.id, locale: market.locale, path: market.legacyPrefix }] : [])
  if (current.status === 'failed') console.warn('[public home] CMS response unavailable for', site.id)
  const home = pathname === '/' && current.status === 'published' ? current.home : null
  if (home === null && current.status !== 'failed') console.warn('[public home] No published home for', site.id)
  return { home, languages }
}
