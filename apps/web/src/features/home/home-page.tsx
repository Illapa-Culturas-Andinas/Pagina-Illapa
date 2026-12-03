import type { Metadata } from 'next'
import { connection } from 'next/server'
import { cache } from 'react'
import { fetchPublicHome } from '../../adapters/public-home'
import { MarketNavigation } from '../../components/navigation/market-navigation'
import { translations, type Locale } from '../../i18n'
import { getMarketSite, sitesById } from '../../sites/registry'
import { HomeTemplate } from '../../templates/home/home-template'

// The CMS stores the home at each site's own root.
const getHome = cache(async (locale: Locale) => {
  await connection()
  return fetchPublicHome(getMarketSite(locale), '/', Object.values(sitesById))
})

export async function generateHomeMetadata(locale: Locale, fallbackTitle: string): Promise<Metadata> {
  const { home } = await getHome(locale)
  return {
    title: home?.seo.title ?? fallbackTitle,
    description: home?.seo.description,
    robots: { index: false, follow: false },
  }
}

export async function HomePage({ locale }: { locale: Locale }) {
  const site = getMarketSite(locale)
  const copy = translations[locale]
  const { home, languages } = await getHome(locale)
  return (
    <>
      <MarketNavigation locale={locale} languages={languages} />
      <HomeTemplate
        title={home?.title ?? copy.heading}
        description={home?.summary ?? copy.description}
        notice={home ? undefined : copy.notice}
        variant={site.homeVariant}
      />
    </>
  )
}
