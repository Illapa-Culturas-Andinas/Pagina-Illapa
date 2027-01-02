import type { CollectionConfig, Field } from 'payload'
import { idOf, inMySites, signedIn } from '../../shared/access.ts'
import { componentBlocks } from '../../catalog/index.ts'
import { image } from '../../catalog/shared/fields.ts'
import { tracked } from '../../shared/activity.ts'
import { categoryFromQuery } from '../categories/defaults.ts'
import { composed, templateFromQuery } from './compose.ts'
import {
  announce,
  composeFromTemplate,
  derivePath,
  pruneEmptyDrafts,
  redirectOldPath,
  requireApproval,
} from './hooks.ts'
import { copyToSite } from './copy.ts'
import { pageLinks } from './links.ts'
import { previewUrl } from './preview.ts'
import { activeSiteFilter, requireOwnSite, siteField } from '../../shared/siteScope.ts'
import { l } from '../../shared/i18n.ts'

export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: l('Página', 'Page', 'Página'), plural: l('Páginas', 'Pages', 'Páginas') },
  admin: {
    useAsTitle: 'title',
    listSearchableFields: ['title', 'path'],
    defaultColumns: ['title', 'path', 'template', '_status', 'updatedAt'],
    group: l('Contenido', 'Content', 'Conteúdo'),
    baseListFilter: activeSiteFilter,
    components: {
      beforeList: ['/admin/pages/PageListHeader#PageListHeader'],
      beforeListTable: ['/admin/pages/PageFilters#PageFilters'],
    },
    livePreview: { url: ({ data, req }) => previewUrl(data, req) },
    preview: (data, { req }) => previewUrl(data, req),
  },
  // Papelera: una página borrada se puede restaurar desde la lista «Papelera».
  trash: true,
  // Borradores con autoguardado (la vista previa se actualiza sola) y publicación programada.
  versions: { maxPerDoc: 25, drafts: { autosave: { interval: 1500 }, schedulePublish: true } },
  endpoints: [copyToSite, pageLinks],
  // Sin sesión no se lee nada por la API del panel: el público recibe solo la proyección de src/public.
  access: { read: inMySites, create: signedIn, update: inMySites, delete: inMySites },
  hooks: {
    afterDelete: tracked('pages').afterDelete,
    afterChange: [...tracked('pages').afterChange, redirectOldPath, pruneEmptyDrafts, announce],
    beforeValidate: [requireOwnSite, derivePath],
    // Al guardar, la página queda con un bloque por componente de su plantilla.
    beforeChange: [requireApproval, composeFromTemplate],
  },
  fields: [
    { name: 'title', label: l('Título', 'Title', 'Título'), type: 'text', required: true },
    { name: 'untitled', type: 'ui', admin: { components: { Field: '/admin/pages/UntitledPage#UntitledPage' } } },
    // El campo lo crea Payload con los borradores; aquí solo se le da el aspecto de la lista.
    {
      name: '_status',
      type: 'select',
      label: l('Estado', 'Status', 'Status'),
      admin: { components: { Cell: '/admin/pages/StatusCell#StatusCell' } },
    } as Field,
    {
      type: 'tabs',
      tabs: [
        {
          label: l('Contenido', 'Content', 'Conteúdo'),
          fields: [
            {
              name: 'template',
              label: l('Tipo de página', 'Page type', 'Tipo de página'),
              type: 'relationship',
              relationTo: 'templates',
              // «Nuevo tour» abre `…/create?template=tour`: la página nace con esa plantilla.
              defaultValue: ({ req }) => templateFromQuery(req),
              admin: {
                // Una plantilla es común a todos los sitios: no se crea ni se edita de paso, desde una página.
                allowCreate: false,
                allowEdit: false,
                description: l(
                  'Cada tipo trae ya sus bloques, en orden: un tour pide precio e itinerario; un artículo, texto e imagen. Sin tipo, la página empieza vacía y usted añade los bloques.',
                  'Each type brings its blocks, in order: a tour asks for price and itinerary; an article, for text and an image. With no type the page starts empty and you add the blocks.',
                  'Cada tipo já traz seus blocos, na ordem: um passeio pede preço e roteiro; um artigo, texto e imagem. Sem tipo, a página começa vazia e você adiciona os blocos.',
                ),
              },
            },
            {
              name: 'templateLock',
              type: 'ui',
              admin: { components: { Field: '/admin/pages/TemplateLock#TemplateLock' } },
            },
            {
              name: 'components',
              label: l('Bloques de la página', 'Page blocks', 'Blocos da página'),
              type: 'blocks',
              blocks: componentBlocks,
              maxRows: 60,
              labels: {
                singular: l('Bloque', 'Block', 'Bloco'),
                plural: l('Bloques de la página', 'Page blocks', 'Blocos da página'),
              },
              admin: { initCollapsed: true },
              // Al leer, el orden es siempre el vigente de la plantilla: reordenarla cambia todas sus páginas.
              hooks: {
                afterRead: [({ value, siblingData, req }) => composed(req, idOf(siblingData?.template), value)],
              },
            },
          ],
        },
        {
          label: l('Resumen y SEO', 'Summary and SEO', 'Resumo e SEO'),
          fields: [
            {
              name: 'excerpt',
              label: l('Resumen', 'Excerpt', 'Resumo'),
              type: 'textarea',
              maxLength: 300,
              admin: {
                description: l(
                  'Se muestra en tarjetas y listados.',
                  'Shown on cards and listings.',
                  'Exibido em cartões e listagens.',
                ),
              },
            },
            // Es la de las tarjetas y listados; entera, la que se comparte en redes.
            image('card', 'image', l('Imagen principal', 'Main image', 'Imagem principal')),
            {
              name: 'byline',
              label: l('Autoría', 'Byline', 'Autoria'),
              type: 'group',
              admin: {
                description: l(
                  'Opcional. Quién firma el contenido y cuándo se revisó por última vez. Se muestra en la página y se declara a los buscadores.',
                  'Optional. Who signs the content and when it was last reviewed. Shown on the page and declared to search engines.',
                  'Opcional. Quem assina o conteúdo e quando foi revisado pela última vez. Exibido na página e declarado aos buscadores.',
                ),
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'author', label: l('Autor', 'Author', 'Autor'), type: 'text' },
                    {
                      name: 'role',
                      label: l('Cargo o especialidad', 'Role or expertise', 'Cargo ou especialidade'),
                      type: 'text',
                    },
                    {
                      name: 'reviewedAt',
                      label: l('Revisado el', 'Reviewed on', 'Revisado em'),
                      type: 'date',
                      admin: { date: { pickerAppearance: 'dayOnly' } },
                    },
                  ],
                },
              ],
            },
            {
              name: 'seo',
              label: 'SEO',
              type: 'group',
              fields: [
                {
                  name: 'keyword',
                  label: l('Búsqueda principal', 'Main search', 'Busca principal'),
                  type: 'text',
                  maxLength: 120,
                  admin: {
                    description: l(
                      'Lo que escribiría en Google quien debería llegar a esta página. No se publica: guía los textos y los avisos.',
                      'What the people who should land on this page would type on Google. Not published: it guides the texts and the checks.',
                      'O que digitaria no Google quem deveria chegar a esta página. Não é publicado: orienta os textos e os avisos.',
                    ),
                  },
                },
                {
                  name: 'title',
                  label: l('Título para buscadores', 'Search title', 'Título para buscadores'),
                  type: 'text',
                  // Se aconseja más corto, pero un título que ya posiciona no se recorta.
                  maxLength: 160,
                  admin: {
                    description: l(
                      'Hasta unos 60 caracteres se lee entero en Google. Se usa tal cual; si lo deja vacío, sale del título de la página y se le añade la marca.',
                      'Up to about 60 characters shows in full on Google. Used as written; when empty, the page title plus the brand is used.',
                      'Até cerca de 60 caracteres aparece inteiro no Google. Usado como está; se ficar vazio, sai do título da página com a marca.',
                    ),
                  },
                },
                {
                  name: 'description',
                  label: l('Descripción para buscadores', 'Search description', 'Descrição para buscadores'),
                  type: 'textarea',
                  maxLength: 400,
                  admin: {
                    description: l(
                      'Hasta unos 155 caracteres se lee entera en Google.',
                      'Up to about 155 characters shows in full on Google.',
                      'Até cerca de 155 caracteres aparece inteira no Google.',
                    ),
                  },
                },
                {
                  name: 'noindex',
                  label: l('No indexar esta página', 'Do not index this page', 'Não indexar esta página'),
                  type: 'checkbox',
                  defaultValue: false,
                },
                {
                  name: 'helper',
                  type: 'ui',
                  admin: { components: { Field: '/admin/seo/SeoHelper#SeoHelper' } },
                },
              ],
            },
            {
              name: 'teamNotes',
              label: l('Lo que sabe el equipo', 'What the team knows', 'O que a equipe sabe'),
              type: 'textarea',
              maxLength: 6000,
              admin: {
                rows: 6,
                description: l(
                  'Para guías, ventas y marketing: experiencia de primera mano, consejos y preguntas que hacen los clientes. No se publica; la IA lo usa para escribir con datos reales. No ponga datos personales de clientes.',
                  'For guides, sales and marketing: first-hand experience, tips and questions clients ask. Not published; the AI uses it to write with real facts. Leave out clients’ personal data.',
                  'Para guias, vendas e marketing: experiência própria, dicas e perguntas que os clientes fazem. Não é publicado; a IA usa para escrever com dados reais. Não inclua dados pessoais de clientes.',
                ),
              },
            },
          ],
        },
      ],
    },
    {
      name: 'ready',
      type: 'ui',
      admin: { position: 'sidebar', components: { Field: '/admin/pages/Ready#Ready' } },
    },
    siteField,
    {
      name: 'reviewRequested',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      label: l('Lista para revisar', 'Ready for review', 'Pronta para revisão'),
      admin: {
        position: 'sidebar',
        description: l(
          'Si su sitio exige aprobación, un administrador publicará la página.',
          'If your site requires approval, an administrator will publish the page.',
          'Se o seu site exige aprovação, um administrador publicará a página.',
        ),
      },
    },
    {
      type: 'collapsible',
      label: l('Dirección en la web', 'Web address', 'Endereço no site'),
      admin: { position: 'sidebar', initCollapsed: false },
      fields: [
        {
          name: 'category',
          label: l('Categoría', 'Category', 'Categoria'),
          type: 'relationship',
          relationTo: 'categories',
          filterOptions: ({ data }) => ({ site: { equals: idOf(data?.site) ?? 0 } }),
          // Un tour nuevo nace en la sección de tours; «Nueva página» de una categoría, en ella.
          defaultValue: ({ req }) => categoryFromQuery(req, 'category'),
          admin: {
            condition: data => !data?.home,
            components: { Field: '/admin/categories/CategoryField#CategoryField' },
          },
        },
        {
          name: 'slug',
          label: l('Final de la dirección (slug)', 'End of the address (slug)', 'Final do endereço (slug)'),
          type: 'text',
          index: true,
          admin: {
            condition: data => !data?.home && !data?.categoryIndex,
            description: l(
              'Se genera a partir del título si lo deja vacío.',
              'Generated from the title when left empty.',
              'Gerado a partir do título se ficar vazio.',
            ),
          },
        },
        {
          name: 'path',
          label: l('Dirección completa', 'Full address', 'Endereço completo'),
          type: 'text',
          index: true,
          admin: { readOnly: true },
        },
      ],
    },
    {
      type: 'collapsible',
      label: l('Más opciones', 'More options', 'Mais opções'),
      admin: { position: 'sidebar', initCollapsed: true },
      fields: [
        {
          name: 'topics',
          label: l('También se relaciona con', 'Also related to', 'Também se relaciona com'),
          type: 'relationship',
          relationTo: 'categories',
          hasMany: true,
          maxRows: 12,
          filterOptions: ({ data }) => ({ site: { equals: idOf(data?.site) ?? 0 } }),
          admin: {
            components: { Field: '/admin/categories/CategoriesField#CategoriesField' },
            description: l(
              'Otras categorías con las que guarda relación (un tour de trekking que pasa por Cusco y Machu Picchu). No cambian su dirección: sirven para enlazarla sola desde esas secciones.',
              'Other categories it relates to (a trekking tour through Cusco and Machu Picchu). They do not change its address: they link it automatically from those sections.',
              'Outras categorias relacionadas (um trekking que passa por Cusco e Machu Picchu). Não mudam o endereço: servem para vinculá-la automaticamente a essas seções.',
            ),
          },
        },
        {
          name: 'publishedAt',
          label: l('Fecha de publicación', 'Publication date', 'Data de publicação'),
          type: 'date',
          admin: { date: { pickerAppearance: 'dayOnly' } },
        },
        {
          name: 'home',
          label: l('Es la portada del sitio', 'This is the site home page', 'É a página inicial do site'),
          type: 'checkbox',
          defaultValue: false,
        },
        {
          name: 'categoryIndex',
          type: 'checkbox',
          defaultValue: false,
          label: l(
            'Es la portada de su categoría',
            'This is the front page of its category',
            'É a capa da sua categoria',
          ),
          admin: {
            condition: data => !data?.home && Boolean(data?.category),
            description: l(
              'La página ocupa la dirección de la categoría (por ejemplo /destinos/cusco/) y sustituye a su listado automático.',
              'The page takes the address of the category (for example /destinations/cusco/) and replaces its automatic listing.',
              'A página ocupa o endereço da categoria (por exemplo /destinos/cusco/) e substitui a listagem automática.',
            ),
          },
        },
      ],
    },
    {
      name: 'copy',
      type: 'ui',
      admin: { position: 'sidebar', components: { Field: '/admin/pages/CopyToSite#CopyToSite' } },
    },
    {
      name: 'assistant',
      type: 'ui',
      admin: { position: 'sidebar', components: { Field: '/admin/assistant/PageAssistant#PageAssistant' } },
    },
    // Enlaza la misma página en los distintos sitios (la fija la copia entre sitios).
    { name: 'translationKey', type: 'text', index: true, admin: { hidden: true } },
  ],
}
