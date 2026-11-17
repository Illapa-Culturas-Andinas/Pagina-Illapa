import type { MarketSite } from '../types'

export const englishSite = {
  id: 'illapa-en',
  locale: 'en',
  name: 'Illapa English',
  stage: 'pilot',
  legacyPrefix: '/',
  homeVariant: 'editorial',
} as const satisfies MarketSite

// andeancultures.com remains a candidate, not a canonical domain.
