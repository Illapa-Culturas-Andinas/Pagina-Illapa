import type { ReactNode } from 'react'
import '../../globals.css'
import { SiteShell } from '../../../components/site-shell'
import { getSite } from '../../../lib/cms'
import { marketById, markets } from '../../../lib/sites'

export const dynamic = 'force-dynamic'

export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ siteId: string }> }) {
  const market = marketById((await params).siteId) ?? markets[0]
  const site = await getSite(market.siteId).catch(() => null)
  return <SiteShell site={site} market={market}>{children}</SiteShell>
}
