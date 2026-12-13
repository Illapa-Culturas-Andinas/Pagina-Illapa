import type { HomeLanguage } from '../../adapters/public-home'
import { localePaths, translations, type Locale } from '../../i18n'
import { defaultSiteByLocale } from '../../sites/registry'

export function MarketNavigation({ locale, languages }: { locale: Locale; languages: HomeLanguage[] }) {
  const copy = translations[locale].navigation
  const labels = { en: copy.english, es: copy.spanish, pt: copy.portuguese }
  const links = languages.filter(language =>
    language.path === localePaths[language.locale] && language.siteId === defaultSiteByLocale[language.locale])
  if (!links.length) return null
  return <nav aria-label={copy.languages}>
    {links.map(language => <a key={language.siteId} href={language.path} lang={language.locale}
      aria-current={language.locale === locale ? 'page' : undefined}>{labels[language.locale]}</a>)}
  </nav>
}
