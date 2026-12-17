import type { CollectionConfig, PayloadRequest } from 'payload'
import { inMySites, signedIn } from '../../shared/access.ts'
import { redirectSource, redirectTarget } from '../../shared/paths.ts'
import { tracked } from '../../shared/activity.ts'
import { activeSiteFilter, requireOwnSite, siteField } from '../../shared/siteScope.ts'
import { errors } from '../../shared/errors.ts'
import { l, say } from '../../shared/i18n.ts'
import { importRedirects } from './import.ts'

const source = (value: unknown, { req }: { req: PayloadRequest }) =>
  typeof value === 'string' && redirectSource(value) ? true : say(req, errors.sitePath)
const target = (value: unknown, { req }: { req: PayloadRequest }) =>
  typeof value === 'string' && redirectTarget(value) ? true : say(req, errors.redirectTarget)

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
    components: { beforeListTable: ['/admin/redirects/ImportRedirects#ImportRedirects'] },
    description: l(
      'Cuando cambia la ruta de una página publicada, aquí se guarda la antigua para que siga llevando a la nueva. También puede cargar en bloque las direcciones de un sitio anterior.',
      'When the path of a published page changes, the old one is kept here so it keeps leading to the new one. You can also bulk-load the addresses of a previous site.',
      'Quando o caminho de uma página publicada muda, o antigo fica aqui para continuar levando ao novo. Você também pode carregar em lote os endereços de um site anterior.',
    ),
  },
  endpoints: [importRedirects],
  access: { read: inMySites, create: signedIn, update: inMySites, delete: inMySites },
  hooks: {
    ...tracked('redirects'),
    beforeValidate: [
      requireOwnSite,
      ({ data }) => {
        if (data?.from) data.from = redirectSource(data.from) ?? data.from
        if (data?.to) data.to = redirectTarget(data.to) ?? data.to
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
          validate: source,
        },
        {
          name: 'to',
          label: l('Ruta nueva', 'New path', 'Caminho novo'),
          type: 'text',
          required: true,
          validate: target,
          admin: {
            description: l(
              'Una ruta de este sitio (/tours/) o una dirección completa de otro dominio (https://…).',
              'A path on this site (/tours/) or a full address on another domain (https://…).',
              'Um caminho deste site (/tours/) ou um endereço completo de outro domínio (https://…).',
            ),
          },
        },
      ],
    },
    siteField,
  ],
}
