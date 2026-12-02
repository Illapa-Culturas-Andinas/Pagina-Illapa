import Link from 'next/link'
import type { HomeLanguage } from '../../adapters/public-home'
import { localePaths, translations, type Locale } from '../../i18n'
import { defaultSiteByLocale } from '../../sites/registry'

export function MarketNavigation({ locale, languages }: { locale: Locale; languages: HomeLanguage[] }) {
  const copy = translations[locale]
  const labels = { en: copy.navigation.english, es: copy.navigation.spanish, pt: copy.navigation.portuguese }
  const links = languages.filter(language =>
    language.path === localePaths[language.locale] && language.siteId === defaultSiteByLocale[language.locale])
  return (
    <header>
      <nav aria-label="Languages">
        <strong>{copy.brand}</strong>
        {links.map(language => (
          <Link key={language.siteId} href={language.path} lang={language.locale}
            aria-current={language.locale === locale ? 'page' : undefined}>
            {labels[language.locale]}
          </Link>
        ))}
      </nav>
    </header>
  )
}
