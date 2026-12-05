import type { Metadata } from 'next'
import '../../globals.css'
import { SiteDocument } from '../../../components/site-document'
import type { Locale } from '../../../i18n'
import { defaultSiteByLocale } from '../../../sites/registry'

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

export default async function QaMarketLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode
  params: Promise<{ market: string }>
}>) {
  const { market } = await params
  const locale: Locale = Object.hasOwn(defaultSiteByLocale, market) ? (market as Locale) : 'en'
  return <SiteDocument locale={locale}>{children}</SiteDocument>
}
