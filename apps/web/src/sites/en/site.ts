import type { MarketSite } from '../types'

export const englishSite = {
  id: 'en',
  name: 'Illapa English',
  stage: 'pilot',
  legacyPrefix: '/',
  deploymentKey: 'illapa-en',
  homeVariant: 'editorial',
} as const satisfies MarketSite

// andeancultures.com remains a candidate, not an approved canonical domain.
