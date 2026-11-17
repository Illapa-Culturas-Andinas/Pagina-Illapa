import type { Locale } from '../i18n'
import { englishSite } from './en/site'
import { spanishSite } from './es/site'
import { portugueseSite } from './pt/site'
import type { MarketSite } from './types'

export const marketSites: Readonly<Record<Locale, MarketSite>> = {
  en: englishSite,
  es: spanishSite,
  pt: portugueseSite,
}

export function getMarketSite(locale: Locale): MarketSite {
  return marketSites[locale]
}
