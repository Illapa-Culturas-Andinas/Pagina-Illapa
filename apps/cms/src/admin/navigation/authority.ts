import { createLocalReq, type Payload, type PayloadRequest, type TypedUser } from 'payload'
import { isAdministrator } from '../../access/administrator'
import { globalCapabilities } from '../../access/permissions'
import { accessibleSites } from '../../editorial/activeSite'
import { templateCapabilities, templateCapability } from '../../editorial/templateAuthority'
import type { GlobalCapability } from '../../access/capabilities'
import { visibleKeys, type NavigationAuthority } from './tree'

const none: NavigationAuthority = { administrator: false, global: [], site: [], templates: { any: false, manage: false, review: false, publish: false } }

/** TER-43: único objeto de autoridad de la navegación, calculado en servidor con
 * datos vigentes (no con el JWT). Lo consumen el sidebar, la barra de contexto y
 * las portadas; las vistas, colecciones y endpoints siguen autorizando por sí
 * mismos cada lectura y escritura. */
export async function navigationAuthority(req: PayloadRequest): Promise<NavigationAuthority> {
  if (!req.user || req.user.collection !== 'users') return none
  const [administrator, global, sites] = await Promise.all([isAdministrator({ req }), globalCapabilities(req), accessibleSites(req)])
  const has = (capability: GlobalCapability) => global.includes(capability)
  return { administrator, global, site: [...new Set(sites.flatMap(site => site.capabilities))],
    templates: { any: templateCapabilities.some(has), manage: has(templateCapability.manage), review: has(templateCapability.review), publish: has(templateCapability.publish) } }
}

/** Claves visibles para los componentes de Payload que reciben `payload` y `user` sin `req`. */
export async function visibleNavigation({ payload, user, req }: { payload: Payload; user?: TypedUser | null; req?: PayloadRequest }): Promise<Set<string>> {
  if (!user || user.collection !== 'users') return new Set()
  return visibleKeys(await navigationAuthority(req?.user ? req : await createLocalReq({ user }, payload)))
}
