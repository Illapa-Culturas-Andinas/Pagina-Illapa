import { frontendPagePath } from '../../../../packages/contracts/frontend-identity-v1.ts'
import type { MarketSite } from './types'

/** Los otros dos sitios cuelgan de la raíz: el sitio en `/` no sirve sus rutas. */
const nested = ['/es/', '/pt/']

/** Ruta pública de una página del sitio; la regla es la del contrato (HU-01). */
export function marketPath(site: MarketSite, pathname: string) {
  return frontendPagePath(site.legacyPrefix, pathname, nested)
}
