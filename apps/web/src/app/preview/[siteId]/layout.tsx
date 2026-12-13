import type { Metadata } from 'next'
import '../../globals.css'
import { SiteDocument } from '../../../components/site-document'
import { sitesById } from '../../../sites/registry'
import type { SiteId } from '../../../sites/types'

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

/** HU-04: la vista previa usa el mismo documento (cabecera y pie) que el sitio público. */
export default async function PreviewLayout({ children, params }: Readonly<{ children: React.ReactNode; params: Promise<{ siteId: string }> }>) {
  const { siteId } = await params
  const site = Object.hasOwn(sitesById, siteId) ? sitesById[siteId as SiteId] : null
  if (!site) return <html lang="en"><body>{children}</body></html>
  return <SiteDocument locale={site.locale} chrome>{children}</SiteDocument>
}
