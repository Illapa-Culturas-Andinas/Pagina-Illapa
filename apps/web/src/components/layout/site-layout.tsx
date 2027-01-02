import type { PublicSite } from '@platform/contracts/content'
import type { ReactNode } from 'react'
import { getSite } from '../../lib/cms'
import { marketOf } from '../../lib/site'
import { SiteShell } from './site-shell'

// Sin CMS la página igualmente responde (con su aviso): la cabecera se muestra sin menú.
const currentSite = () => getSite().catch(() => null)

const framed = (site: PublicSite | null, children: ReactNode) => (
  <SiteShell site={site} market={marketOf(site)}>
    {children}
  </SiteShell>
)

/** Marco de toda página publicada: cabecera y pie con los datos del CMS. */
export async function SiteLayout({ children }: { children: ReactNode }) {
  return framed(await currentSite(), children)
}

/** El mismo marco en la vista previa del panel, que no es una visita: no se mide. */
export async function PreviewLayout({ children }: { children: ReactNode }) {
  const site = await currentSite()
  return framed(site && { ...site, measurement: undefined }, children)
}
