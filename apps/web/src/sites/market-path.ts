import { isSettingsPath } from '../../../../packages/contracts/public-settings-v2.ts'
import type { MarketSite } from './types'

const reserved = new Set(['admin', 'api', 'qa', 'public', '_next', '_vercel', 'robots.txt', 'sitemap.xml', 'favicon.ico'])

export function marketPath(site: MarketSite, pathname: string) {
  if (!isSettingsPath(pathname)) return null
  const first = pathname.split('/')[1]
  if (reserved.has(first) || first.startsWith('sitemap') || site.legacyPrefix === '/' && (first === 'es' || first === 'pt')) return null
  return site.legacyPrefix + pathname.slice(1)
}
