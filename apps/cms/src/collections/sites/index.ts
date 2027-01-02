import type { CollectionConfig } from 'payload'
import { adminOnly, isAdmin, siteIds } from '../../shared/access.ts'
import { tracked } from '../../shared/activity.ts'
import { errors } from '../../shared/errors.ts'
import { l } from '../../shared/i18n.ts'
import { refuseIfUsed } from '../../shared/inUse.ts'
import { contact } from './tabs/contact.ts'
import { footer } from './tabs/footer.ts'
import { header } from './tabs/header.ts'
import { identity } from './tabs/identity.ts'
import { measurement } from './tabs/measurement.ts'
import { menu } from './tabs/menu.ts'

/** Un sitio es un mercado con su idioma, dominio, identidad, navegación y contenido propios. */
export const Sites: CollectionConfig = {
  slug: 'sites',
  labels: { singular: l('Sitio', 'Site', 'Site'), plural: l('Sitios', 'Sites', 'Sites') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'siteId', 'locale', 'url'],
    group: l('Administración', 'Administration', 'Administração'),
  },
  access: {
    read: ({ req }) => (!req.user ? false : isAdmin(req.user) ? true : { id: { in: siteIds(req.user) } }),
    create: adminOnly,
    delete: adminOnly,
    // El editor mantiene la navegación y los datos de contacto de sus sitios.
    update: ({ req }) => (!req.user ? false : isAdmin(req.user) ? true : { id: { in: siteIds(req.user) } }),
  },
  hooks: {
    ...tracked('sites'),
    beforeDelete: [
      refuseIfUsed(
        [
          { collection: 'pages', field: 'site' },
          { collection: 'categories', field: 'site' },
          { collection: 'redirects', field: 'site' },
        ],
        errors.siteInUse,
      ),
      // Las revisiones técnicas no impiden borrar el sitio: sin él no dicen nada.
      async ({ req, id }) => {
        await req.payload.delete({ collection: 'crawls', req, overrideAccess: true, where: { site: { equals: id } } })
      },
    ],
  },
  fields: [{ type: 'tabs', tabs: [identity, menu, header, footer, contact, measurement] }],
}
