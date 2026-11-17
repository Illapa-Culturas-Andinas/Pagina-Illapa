import { MarketNavigation } from '../../components/navigation/market-navigation'
import { translations, type Locale } from '../../i18n'
import { getMarketSite } from '../../sites/registry'
import { HomeTemplate } from '../../templates/home/home-template'

export function HomePage({ locale }: { locale: Locale }) {
  const site = getMarketSite(locale)
  const copy = translations[locale]
  return (
    <>
      <MarketNavigation locale={locale} />
      <HomeTemplate
        title={copy.heading}
        description={copy.description}
        notice={copy.notice}
        variant={site.homeVariant}
      />
    </>
  )
}
