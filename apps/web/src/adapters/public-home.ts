
import type { PublicPageV2 } from '../../../../packages/contracts/public-v2.client.ts'
import type { Locale } from '../i18n/index.ts'
import type { MarketSite } from '../sites/types.ts'
import { readMarketRoute } from './public-market-route.ts'

export type HomeLanguage = { siteId: string; locale: Locale; path: string }
type HomeRead = { status: 'published'; page: PublicPageV2 } | { status: 'absent' | 'failed' }
type Market = Pick<MarketSite, 'id' | 'locale' | 'legacyPrefix'>

async function readHome(siteId: string): Promise<HomeRead> {
  try {
    const route = await readMarketRoute(siteId, '/')
    if (route === null) return { status: 'absent' }
    if (route.kind === 'page') return { status: 'published', page: route }
  } catch {
    // Connection details and response bodies can contain credentials.
  }
  return { status: 'failed' }
}

export async function fetchPublicHome(
  site: Pick<MarketSite, 'id' | 'locale'>, pathname: string, markets: readonly Market[],
) {
  const index = markets.findIndex(market => market.id === site.id && market.locale === site.locale)
  const reads = index < 0 ? [] : await Promise.all(markets.map(market => readHome(market.id)))
  const current = reads[index]
  const languages: HomeLanguage[] = markets.flatMap((market, position) => reads[position]?.status === 'published'
    ? [{ siteId: market.id, locale: market.locale, path: market.legacyPrefix }] : [])
  return {
    home: pathname === '/' && current?.status === 'published' ? current.page : null,
    failed: current === undefined || current.status === 'failed',
    languages,
  }
}
