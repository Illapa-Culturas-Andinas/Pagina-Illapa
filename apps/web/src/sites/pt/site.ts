import type { MarketSite } from '../types'

export const portugueseSite = {
  id: 'pt',
  name: 'Illapa Português',
  stage: 'planned',
  legacyPrefix: '/pt/',
  deploymentKey: 'illapa-pt',
  homeVariant: 'standard',
} as const satisfies MarketSite
