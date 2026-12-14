import type { CollectionConfig, Field, PayloadRequest } from 'payload'
import { siteLocales } from '../../../../../packages/contracts/content.ts'
import { adminField, adminOnly, isAdmin, siteIds } from '../../shared/access.ts'
import { tracked } from '../../shared/activity.ts'
import { errors } from '../../shared/errors.ts'
import { l, say } from '../../shared/i18n.ts'
import { refuseIfUsed } from '../../shared/inUse.ts'

const link: Field[] = [
  {
    type: 'row',
    fields: [
      { name: 'label', label: l('Texto', 'Label', 'Texto'), type: 'text', required: true },
      {
        name: 'url',
        label: l('Enlace', 'Link', 'Link'),
        type: 'text',
        required: true,
        admin: {
          description: l(
            'Ruta del sitio (/tours/) o dirección https://',
            'Site path (/tours/) or https:// address',
            'Caminho do site (/tours/) ou endereço https://',
          ),
        },
      },
    ],
  },
]
const localeNames = { en: 'English', es: 'Español', pt: 'Português' } as const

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
    ],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: l('Identidad', 'Identity', 'Identidade'),
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'name', label: l('Nombre', 'Name', 'Nome'), type: 'text', required: true },
                {
                  name: 'siteId',
                  label: l('Identificador', 'Identifier', 'Identificador'),
                  type: 'text',
                  required: true,
                  unique: true,
                  index: true,
                  access: { update: () => false },
                  validate: (value: unknown, { req }: { req: PayloadRequest }) =>
                    (typeof value === 'string' && /^[a-z][a-z0-9-]{1,39}$/.test(value)) ||
                    say(req, errors.siteIdFormat),
                  admin: {
                    description: l(
                      'Lo usa la web para pedir el contenido. No cambia después.',
                      'Used by the website to request content. Cannot change later.',
                      'Usado pelo site para pedir o conteúdo. Não muda depois.',
                    ),
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'locale',
                  label: l('Idioma', 'Language', 'Idioma'),
                  type: 'select',
                  required: true,
                  access: { update: adminField },
                  options: siteLocales.map(value => ({ value, label: localeNames[value] })),
                  admin: {
                    description: l(
                      'Idioma del contenido y del panel mientras este sitio esté activo.',
                      'Language of the content and of the panel while this site is active.',
                      'Idioma do conteúdo e do painel enquanto este site estiver ativo.',
                    ),
                  },
                },
                {
                  name: 'url',
                  label: l('Dirección pública', 'Public address', 'Endereço público'),
                  type: 'text',
                  required: true,
                  access: { update: adminField },
                  validate: (value: unknown, { req }: { req: PayloadRequest }) => {
                    try {
                      return (
                        ['http:', 'https:'].includes(new URL(String(value)).protocol) || say(req, errors.urlProtocol)
                      )
                    } catch {
                      return say(req, errors.urlInvalid)
                    }
                  },
                  admin: {
                    description: l(
                      'Dónde se sirve este sitio, por ejemplo https://www.ejemplo.com',
                      'Where this site is served, e.g. https://www.example.com',
                      'Onde este site é servido, por exemplo https://www.exemplo.com',
                    ),
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'legalName',
                  label: l('Nombre de la empresa', 'Company name', 'Nome da empresa'),
                  type: 'text',
                  admin: {
                    description: l(
                      'Se muestra en el pie y en los datos para buscadores.',
                      'Shown in the footer and in search engine data.',
                      'Exibido no rodapé e nos dados para buscadores.',
                    ),
                  },
                },
                { name: 'tagline', label: l('Lema', 'Tagline', 'Slogan'), type: 'text' },
              ],
            },
            {
              name: 'requireReview',
              type: 'checkbox',
              defaultValue: false,
              access: { update: adminField },
              label: l(
                'Los editores necesitan aprobación para publicar',
                'Editors need approval to publish',
                'Os editores precisam de aprovação para publicar',
              ),
              admin: {
                description: l(
                  'Con esta política, el editor marca su página como «Lista para revisar» y un administrador la publica.',
                  'With this policy, editors mark a page as "Ready for review" and an administrator publishes it.',
                  'Com esta política, o editor marca a página como «Pronta para revisão» e um administrador a publica.',
                ),
              },
            },
            { name: 'logo', label: l('Logotipo', 'Logo', 'Logotipo'), type: 'upload', relationTo: 'media' },
          ],
        },
        {
          label: l('Menú', 'Menu', 'Menu'),
          fields: [
            {
              name: 'menu',
              label: l('Menú principal', 'Main menu', 'Menu principal'),
              type: 'array',
              maxRows: 10,
              admin: { components: { RowLabel: '/admin/shared/ItemLabel#ItemLabel' } },
              labels: { singular: l('Entrada', 'Item', 'Item'), plural: l('Entradas', 'Items', 'Itens') },
              fields: [
                ...link,
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'image',
                      label: l(
                        'Imagen del submenú (opcional)',
                        'Submenu image (optional)',
                        'Imagem do submenu (opcional)',
                      ),
                      type: 'upload',
                      relationTo: 'media',
                    },
                    {
                      name: 'text',
                      label: l(
                        'Texto destacado del submenú (opcional)',
                        'Submenu highlight text (optional)',
                        'Texto de destaque do submenu (opcional)',
                      ),
                      type: 'textarea',
                    },
                  ],
                },
                {
                  name: 'children',
                  label: l('Submenú', 'Submenu', 'Submenu'),
                  type: 'array',
                  maxRows: 12,
                  fields: link,
                  admin: { components: { RowLabel: '/admin/shared/ItemLabel#ItemLabel' } },
                  labels: { singular: l('Enlace', 'Link', 'Link'), plural: l('Enlaces', 'Links', 'Links') },
                },
              ],
            },
          ],
        },
        {
          label: l('Cabecera', 'Header', 'Cabeçalho'),
          fields: [
            {
              name: 'secondaryMenu',
              label: l('Enlaces secundarios', 'Secondary links', 'Links secundários'),
              type: 'array',
              maxRows: 6,
              fields: link,
              labels: { singular: l('Enlace', 'Link', 'Link'), plural: l('Enlaces', 'Links', 'Links') },
              admin: {
                components: { RowLabel: '/admin/shared/ItemLabel#ItemLabel' },
                description: l(
                  'Se muestran sobre el menú principal: blog, quiénes somos, contacto…',
                  'Shown above the main menu: blog, about us, contact…',
                  'Exibidos acima do menu principal: blog, quem somos, contato…',
                ),
              },
            },
            {
              name: 'headerButton',
              label: l('Botón destacado', 'Highlighted button', 'Botão de destaque'),
              type: 'group',
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'label', label: l('Texto', 'Label', 'Texto'), type: 'text' },
                    { name: 'url', label: l('Enlace', 'Link', 'Link'), type: 'text' },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: l('Pie de página', 'Footer', 'Rodapé'),
          fields: [
            {
              name: 'footerAbout',
              label: l('Texto sobre la empresa', 'About text', 'Texto sobre a empresa'),
              type: 'textarea',
            },
            {
              name: 'footerColumns',
              label: l('Columnas de enlaces', 'Link columns', 'Colunas de links'),
              type: 'array',
              maxRows: 4,
              admin: { components: { RowLabel: '/admin/shared/ItemLabel#ItemLabel' } },
              labels: { singular: l('Columna', 'Column', 'Coluna'), plural: l('Columnas', 'Columns', 'Colunas') },
              fields: [
                { name: 'title', label: l('Título', 'Title', 'Título'), type: 'text', required: true },
                {
                  name: 'links',
                  label: l('Enlaces', 'Links', 'Links'),
                  type: 'array',
                  maxRows: 12,
                  fields: link,
                  admin: { components: { RowLabel: '/admin/shared/ItemLabel#ItemLabel' } },
                },
              ],
            },
            { name: 'footerLegal', label: l('Texto legal', 'Legal text', 'Texto legal'), type: 'text' },
          ],
        },
        {
          label: l('Contacto y redes', 'Contact and social', 'Contato e redes'),
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'email', label: l('Correo', 'Email', 'E-mail'), type: 'email' },
                { name: 'phone', label: l('Teléfono', 'Phone', 'Telefone'), type: 'text' },
                {
                  name: 'whatsapp',
                  label: 'WhatsApp',
                  type: 'text',
                  admin: {
                    description: l(
                      'Solo dígitos con código de país: 51944714563',
                      'Digits only with country code: 51944714563',
                      'Apenas dígitos com código do país: 51944714563',
                    ),
                  },
                },
              ],
            },
            { name: 'address', label: l('Dirección', 'Address', 'Endereço'), type: 'text' },
            {
              name: 'social',
              label: l('Redes sociales', 'Social networks', 'Redes sociais'),
              type: 'array',
              maxRows: 8,
              admin: { components: { RowLabel: '/admin/shared/ItemLabel#ItemLabel' } },
              labels: { singular: l('Red', 'Network', 'Rede'), plural: l('Redes', 'Networks', 'Redes') },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'network',
                      label: l('Red', 'Network', 'Rede'),
                      type: 'select',
                      required: true,
                      options: ['facebook', 'instagram', 'youtube', 'tiktok', 'tripadvisor', 'linkedin'],
                    },
                    { name: 'url', label: l('Dirección', 'Address', 'Endereço'), type: 'text', required: true },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
}
