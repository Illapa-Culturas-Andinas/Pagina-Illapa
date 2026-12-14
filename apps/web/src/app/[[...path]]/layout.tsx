import type { ReactNode } from 'react'
import '../globals.css'
import { SiteShell } from '../../components/site-shell'
import { getSite } from '../../lib/cms'
import { resolveRoute } from '../../lib/sites'

export const dynamic = 'force-dynamic'

export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ path?: string[] }> }) {
  const { market } = resolveRoute((await params).path)
  // Sin CMS la página igualmente responde (con su aviso): la cabecera se muestra sin menú.
  const site = await getSite(market.siteId).catch(() => null)
  return <SiteShell site={site} market={market}>{children}</SiteShell>
}
