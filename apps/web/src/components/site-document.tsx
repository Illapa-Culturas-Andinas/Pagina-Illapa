import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { resolveCmsAssetUrl } from '../adapters/public-page-v2'
import type { Locale } from '../i18n'
import { getMarketSite } from '../sites/registry'
import { getHome, getSettings } from './layout/market-data'
import { SiteFooter } from './layout/site-footer'
import { SiteHeader } from './layout/site-header'

export async function siteMetadata(locale: Locale): Promise<Metadata> {
  const settings = await getSettings(locale)
  const icon = settings?.favicon && resolveCmsAssetUrl(settings.favicon.urls.card)
  return {
    title: settings?.seo?.title ?? settings?.title,
    description: settings?.seo?.description,
    ...(icon ? { icons: [{ url: icon, type: 'image/webp' }] } : {}),
    robots: { index: false, follow: false },
  }
}

export async function SiteDocument({ locale, children, chrome = false }: { locale: Locale; children: ReactNode; chrome?: boolean }) {
  // QA has its own scoped document and presentation.
  if (!chrome) return <html lang={locale}><body>{children}</body></html>
  const site = getMarketSite(locale)
  const [settings, { languages }] = await Promise.all([getSettings(locale), getHome(locale)])
  return <html lang={settings?.locale ?? locale}><body data-brand-tone={settings?.brandTone}>
    <SiteHeader site={site} settings={settings} languages={languages} />
    {children}
    {settings && <SiteFooter site={site} settings={settings} />}
  </body></html>
}
