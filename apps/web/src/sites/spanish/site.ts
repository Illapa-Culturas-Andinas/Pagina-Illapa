import type { MarketSite } from '../types'

export const spanishSite = {
  id: 'illapa-es',
  locale: 'es',
  name: 'Illapa Español',
  stage: 'planned',
  legacyPrefix: '/es/',
  homeVariant: 'standard',
} as const satisfies MarketSite

// Moving Spanish to the illapa.com root requires a separate SEO decision.
