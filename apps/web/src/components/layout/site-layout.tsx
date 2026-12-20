import type { ReactNode } from 'react'
import { getSite } from '../../lib/cms'
import { marketOf } from '../../lib/site'
import { SiteShell } from './site-shell'

/** Marco de toda página del sitio (publicada o en vista previa): cabecera y pie con los datos del CMS. */
export async function SiteLayout({ children }: { children: ReactNode }) {
  // Sin CMS la página igualmente responde (con su aviso): la cabecera se muestra sin menú.
  const site = await getSite().catch(() => null)
  return (
    <SiteShell site={site} market={marketOf(site)}>
      {children}
    </SiteShell>
  )
}
