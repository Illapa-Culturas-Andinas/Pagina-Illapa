import { APIError, type CollectionBeforeValidateHook, type Field } from 'payload'
import { activeSite } from '../access/activeSite.ts'
import { isAdmin, siteIds } from '../access/roles.ts'
import { l } from '../i18n.ts'

/** Campo `site` de todo contenido que pertenece a un sitio. Se fija al crear (por defecto,
 * el sitio activo) y no cambia después. */
export const siteField: Field = {
  name: 'site', label: l('Sitio', 'Site', 'Site'), type: 'relationship', relationTo: 'sites', required: true, index: true,
  defaultValue: ({ req }) => activeSite(req) ?? undefined,
  // Sin usuario es trabajo del sistema (siembra); el editor solo elige entre sus sitios.
  filterOptions: ({ req }) => !req.user || isAdmin(req.user) ? true : { id: { in: siteIds(req.user) } },
  access: { update: () => false },
  admin: { position: 'sidebar' },
}

/** Un editor solo crea contenido en sus sitios, venga la petición del panel o de la API. */
export const requireOwnSite: CollectionBeforeValidateHook = ({ data, operation, req }) => {
  if (operation !== 'create' || !req.user || isAdmin(req.user) || !data) return data
  const site = typeof data.site === 'object' && data.site ? data.site.id : data.site
  if (!siteIds(req.user).includes(Number(site))) throw new APIError('No tiene acceso a ese sitio.', 403)
  return data
}

/** Listados del panel: solo el sitio activo. */
export const activeSiteFilter = ({ req }: { req: Parameters<typeof activeSite>[0] }) => {
  const site = activeSite(req)
  return site === null ? null : { site: { equals: site } }
}
