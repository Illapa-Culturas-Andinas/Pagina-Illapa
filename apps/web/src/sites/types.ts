import type { Locale } from '../i18n'

export type HomeVariant = 'editorial' | 'standard'
export type MarketStage = 'pilot' | 'planned'

/** Technical site configuration only. Payload will own editorial content and SEO. */
export interface MarketSite {
  readonly id: Locale
  readonly name: string
  readonly stage: MarketStage
  readonly legacyPrefix: string
  readonly deploymentKey: string
  readonly homeVariant: HomeVariant
}
