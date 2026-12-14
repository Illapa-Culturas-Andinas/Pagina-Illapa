import type { CollectionConfig, PayloadRequest } from 'payload'
import { inMySites, signedIn } from '../../shared/access.ts'
import { normalizePath } from '../../shared/paths.ts'
import { tracked } from '../../shared/activity.ts'
import { activeSiteFilter, requireOwnSite, siteField } from '../../shared/siteScope.ts'
import { errors } from '../../shared/errors.ts'
import { l, say } from '../../shared/i18n.ts'

const path = (value: unknown, { req }: { req: PayloadRequest }) =>
  typeof value === 'string' && normalizePath(value) ? true : say(req, errors.sitePath)

/** Redirecciones de un sitio. Se crean solas cuando cambia la ruta de una página publicada,
 * para que los enlaces antiguos sigan funcionando; también se pueden añadir a mano. */
export const Redirects: CollectionConfig = {
  slug: 'redirects',
  labels: {
    singular: l('Redirección', 'Redirect', 'Redirecionamento'),
    plural: l('Redirecciones', 'Redirects', 'Redirecionamentos'),
  },
  admin: {
    useAsTitle: 'from',
    defaultColumns: ['from', 'to', 'site', 'updatedAt'],
    group: l('Contenido', 'Content', 'Conteúdo'),
    baseListFilter: activeSiteFilter,
    description: l(
      'Cuando cambia la ruta de una página publicada, aquí se guarda la antigua para que siga llevando a la nueva.',
      'When the path of a published page changes, the old one is kept here so it keeps leading to the new one.',
      'Quando o caminho de uma página publicada muda, o antigo fica aqui para continuar levando ao novo.',
    ),
  },
  access: { read: inMySites, create: signedIn, update: inMySites, delete: inMySites },
  hooks: {
    ...tracked('redirects'),
    beforeValidate: [
      requireOwnSite,
      ({ data }) => {
        if (data?.from) data.from = normalizePath(data.from) ?? data.from
        if (data?.to) data.to = normalizePath(data.to) ?? data.to
        return data
      },
    ],
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'from',
          label: l('Ruta antigua', 'Old path', 'Caminho antigo'),
          type: 'text',
          required: true,
          index: true,
          validate: path,
        },
        {
          name: 'to',
          label: l('Ruta nueva', 'New path', 'Caminho novo'),
          type: 'text',
          required: true,
          validate: path,
        },
      ],
    },
    siteField,
  ],
}
