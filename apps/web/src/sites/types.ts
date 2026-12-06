import type { Locale } from '../i18n'

/**
 * A site is an independently published property. Its ID is distinct from
 * locale: future English-speaking markets may need different sites.
 */
export type SiteId = 'illapa-en' | 'illapa-es' | 'illapa-pt'
export type HomeVariant = 'editorial' | 'standard'

export interface MarketSite {
  readonly id: SiteId
  readonly locale: Locale
  readonly legacyPrefix: string
  readonly homeVariant: HomeVariant
}
