import type { PayloadRequest, Tab } from 'payload'
import { siteLocales } from '@platform/contracts/content'
import { adminField } from '../../../shared/access.ts'
import { errors } from '../../../shared/errors.ts'
import { image } from '../../../catalog/shared/fields.ts'
import { l, say } from '../../../shared/i18n.ts'

const localeNames = { en: 'English', es: 'Español', pt: 'Português' } as const

/** Identidad del sitio: nombre, identificador, idioma, dirección y política de publicación. */
export const identity: Tab = {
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
            (typeof value === 'string' && /^[a-z][a-z0-9-]{1,39}$/.test(value)) || say(req, errors.siteIdFormat),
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
              return ['http:', 'https:'].includes(new URL(String(value)).protocol) || say(req, errors.urlProtocol)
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
      name: 'taxId',
      label: l('Número de contribuyente (RUC)', 'Tax ID (RUC)', 'Número de contribuinte (RUC)'),
      type: 'text',
      maxLength: 20,
      admin: {
        width: '50%',
        description: l(
          'Encabeza el libro de reclamaciones junto al nombre de la empresa y su dirección.',
          'Heads the claims book next to the company name and its address.',
          'Encabeça o livro de reclamações junto ao nome da empresa e seu endereço.',
        ),
      },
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
          'Con esta política, el editor marca su página como «Lista para revisar» y su jefe de área o un administrador la publica.',
          'With this policy, editors mark a page as "Ready for review" and their area manager or an administrator publishes it.',
          'Com esta política, o editor marca a página como «Pronta para revisão» e o chefe de área ou um administrador a publica.',
        ),
      },
    },
    image('logo', 'logo', l('Logotipo', 'Logo', 'Logotipo')),
  ],
}
