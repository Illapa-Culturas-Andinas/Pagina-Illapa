import type { ReactNode } from 'react'
import { SiteShell } from '../../../components/layout/site-shell'
import { getSite } from '../../../lib/cms'
import { marketOf } from '../../../lib/site'

export const dynamic = 'force-dynamic'

export default async function Layout({ children }: { children: ReactNode }) {
  const site = await getSite().catch(() => null)
  return (
    <SiteShell site={site} market={marketOf(site)}>
      {children}
    </SiteShell>
  )
}
