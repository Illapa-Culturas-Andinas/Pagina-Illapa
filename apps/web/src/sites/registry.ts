import type { Locale } from '../i18n'
import { englishSite } from './en/site'
import { spanishSite } from './es/site'
import { portugueseSite } from './pt/site'
import type { MarketSite, SiteId } from './types'

export const sitesById: Readonly<Record<SiteId, MarketSite>> = {
  'illapa-en': englishSite,
  'illapa-es': spanishSite,
  'illapa-pt': portugueseSite,
}

/** Temporary mapping for the three current language routes. */
export const defaultSiteByLocale: Readonly<Record<Locale, SiteId>> = {
  en: 'illapa-en',
  es: 'illapa-es',
  pt: 'illapa-pt',
}

export function getMarketSite(locale: Locale): MarketSite {
  return sitesById[defaultSiteByLocale[locale]]
}
