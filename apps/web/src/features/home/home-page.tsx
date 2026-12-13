
import type { Metadata } from 'next'
import { getCmsOrigin } from '../../adapters/public-page-v2'
import { getHome, getSettings } from '../../components/layout/market-data'
import { translations, type Locale } from '../../i18n'
import { marketPath } from '../../sites/market-path'
import { getMarketSite } from '../../sites/registry'
import { HomeTemplate } from '../../templates/home/home-template'
import { PublicComposition } from '../qa-page/public-composition'

export async function generateHomeMetadata(locale: Locale, fallbackTitle: string): Promise<Metadata> {
  const [{ home, failed }, settings] = await Promise.all([getHome(locale), getSettings(locale)])
  if (failed) throw new Error('La portada publicada no está disponible')
  return {
    title: settings?.seo?.title ?? home?.seo.title ?? settings?.title ?? fallbackTitle,
    description: settings?.seo?.description ?? home?.seo.description,
    robots: { index: false, follow: false },
  }
}

export async function HomePage({ locale }: { locale: Locale }) {
  const site = getMarketSite(locale)
  const copy = translations[locale]
  const { home, failed } = await getHome(locale)
  if (failed) throw new Error('La portada publicada no está disponible')
  return <HomeTemplate
    title={home?.title ?? copy.heading}
    description={home?.summary ?? copy.description}
    notice={home ? undefined : copy.notice}
    variant={site.homeVariant}
  >
    {home && <PublicComposition page={home} context={{ locale, cmsOrigin: getCmsOrigin(), href: path => marketPath(site, path) }} />}
  </HomeTemplate>
}
