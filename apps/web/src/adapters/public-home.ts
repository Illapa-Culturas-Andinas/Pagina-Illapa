import type { Locale } from '../i18n'
import type { MarketSite } from '../sites/types'

type PublicSite = { siteId: string; locale: Locale }
export type HomeLanguage = PublicSite & { path: string }
type HomeContent = { title: string; summary: string; seo: { title: string; description: string } }
type PublicHome = {
  site: PublicSite | null
  home: HomeContent | null
  languages: HomeLanguage[]
}

const fallback: PublicHome = { site: null, home: null, languages: [] }
const revalidate = 60

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isSite(value: unknown): value is PublicSite {
  return isRecord(value) && typeof value.siteId === 'string' &&
    (value.locale === 'en' || value.locale === 'es' || value.locale === 'pt')
}

function isLanguage(value: unknown): value is HomeLanguage {
  return isRecord(value) && typeof value.path === 'string' && isSite(value)
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isContent(value: unknown): value is HomeContent {
  return isRecord(value) && hasText(value.title) && hasText(value.summary) &&
    isRecord(value.seo) && hasText(value.seo.title) && hasText(value.seo.description)
}

function isPublicHome(value: unknown, site: Pick<MarketSite, 'id' | 'locale'>): value is PublicHome {
  if (!isRecord(value) || !Array.isArray(value.languages) || !value.languages.every(isLanguage)) return false
  if (value.site === null) return value.home === null
  return isSite(value.site) && value.site.siteId === site.id && value.site.locale === site.locale &&
    (value.home === null || isContent(value.home))
}

export async function fetchPublicHome(site: Pick<MarketSite, 'id' | 'locale'>, pathname: string): Promise<PublicHome> {
  try {
    const origin = new URL(process.env.CMS_BASE_URL ?? '')
    if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
      throw new Error('Invalid CMS origin')
    }
    const url = new URL('/api/public/home', origin)
    url.searchParams.set('siteId', site.id)
    url.searchParams.set('pathname', pathname)
    const options = () => ({ redirect: 'error' as const, signal: AbortSignal.timeout(5000) })
    let response = await fetch(url, { ...options(), next: { revalidate } })
    // Next can serve a stale cache entry while it refreshes in the background.
    // After the freshness window, wait for the CMS and fall back if it is down.
    const servedAt = Date.parse(response.headers.get('date') ?? '')
    if (Date.now() - servedAt >= revalidate * 1000) {
      response = await fetch(url, { ...options(), cache: 'no-store' })
    }
    if (response.ok) {
      const result: unknown = await response.json()
      if (isPublicHome(result, site)) {
        if (result.home === null) console.warn('[public home] No published home for', site.id)
        return result
      }
    }
  } catch {
    // Connection details and response bodies can contain credentials.
  }
  console.warn('[public home] CMS response unavailable for', site.id)
  return fallback
}
