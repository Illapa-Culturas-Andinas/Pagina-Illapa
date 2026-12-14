import type { ReactNode } from 'react'
import '../globals.css'
import { SiteShell } from '../../components/site-shell'
import { getSite } from '../../lib/cms'
import { marketOf } from '../../lib/site'

export const dynamic = 'force-dynamic'

export default async function Layout({ children }: { children: ReactNode }) {
  // Sin CMS la página igualmente responde (con su aviso): la cabecera se muestra sin menú.
  const site = await getSite().catch(() => null)
  return <SiteShell site={site} market={marketOf(site)}>{children}</SiteShell>
}
