import type { Metadata } from 'next'
import { getHome, getSettings } from '../../components/layout/market-data'
import { translations, type Locale } from '../../i18n'
import { getMarketSite } from '../../sites/registry'
import { HomeTemplate } from '../../templates/home/home-template'

export async function generateHomeMetadata(locale: Locale, fallbackTitle: string): Promise<Metadata> {
  const [{ home }, settings] = await Promise.all([getHome(locale), getSettings(locale)])
  return {
    title: settings?.seo?.title ?? home?.seo.title ?? settings?.title ?? fallbackTitle,
    description: settings?.seo?.description ?? home?.seo.description,
    robots: { index: false, follow: false },
  }
}

export async function HomePage({ locale }: { locale: Locale }) {
  const site = getMarketSite(locale)
  const copy = translations[locale]
  const { home } = await getHome(locale)
  return <HomeTemplate
    title={home?.title ?? copy.heading}
    description={home?.summary ?? copy.description}
    notice={home ? undefined : copy.notice}
    variant={site.homeVariant}
  />
}
