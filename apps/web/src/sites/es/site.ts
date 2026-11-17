import type { MarketSite } from '../types'

export const spanishSite = {
  id: 'es',
  name: 'Illapa Español',
  stage: 'planned',
  legacyPrefix: '/es/',
  deploymentKey: 'illapa-es',
  homeVariant: 'standard',
} as const satisfies MarketSite

// Moving Spanish to the illapa.com root needs a separate SEO decision.
