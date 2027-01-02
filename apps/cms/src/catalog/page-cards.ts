import { l } from '../shared/i18n.ts'
import { card } from './shared/card.ts'
import { define } from './shared/define.ts'
import { button, intro, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Tarjetas que enlazan a otras páginas del mismo sitio: tours o artículos. */
export const pageCards = define<'page-cards'>({
  label: l('Tarjetas de páginas', 'Page cards', 'Cartões de páginas'),
  fields: [
    title,
    intro,
    {
      type: 'row',
      fields: [
        {
          name: 'style',
          label: l('Estilo', 'Style', 'Estilo'),
          type: 'select',
          defaultValue: 'tours',
          required: true,
          options: [
            {
              value: 'tours',
              label: l('Tours (precio y duración)', 'Tours (price and duration)', 'Passeios (preço e duração)'),
            },
            {
              value: 'posts',
              label: l('Artículos (fecha y resumen)', 'Posts (date and excerpt)', 'Artigos (data e resumo)'),
            },
          ],
        },
        {
          name: 'layout',
          label: l('Disposición', 'Layout', 'Disposição'),
          type: 'select',
          defaultValue: 'grid',
          required: true,
          options: [
            { value: 'grid', label: l('Cuadrícula', 'Grid', 'Grade') },
            { value: 'carousel', label: l('Carrusel', 'Carousel', 'Carrossel') },
          ],
        },
        text('badge', l('Etiqueta de las tarjetas', 'Card badge', 'Etiqueta dos cartões'), { maxLength: 24 }),
      ],
    },
    {
      name: 'source',
      label: l('Qué páginas mostrar', 'Which pages to show', 'Quais páginas mostrar'),
      type: 'select',
      defaultValue: 'manual',
      required: true,
      options: [
        { value: 'manual', label: l('Las que elija aquí', 'The ones chosen here', 'As escolhidas aqui') },
        {
          value: 'auto',
          label: l('Automático: páginas relacionadas', 'Automatic: related pages', 'Automático: páginas relacionadas'),
        },
      ],
    },
    {
      type: 'row',
      admin: { condition: (_, block) => block?.source === 'auto' },
      fields: [
        {
          name: 'autoFrom',
          label: l('Relacionadas con', 'Related to', 'Relacionadas com'),
          type: 'select',
          defaultValue: 'related',
          options: [
            {
              value: 'related',
              label: l(
                'Esta página (misma categoría o temas)',
                'This page (same category or topics)',
                'Esta página (mesma categoria ou temas)',
              ),
            },
            {
              value: 'category',
              label: l('Una categoría concreta', 'A specific category', 'Uma categoria específica'),
            },
          ],
        },
        {
          name: 'autoCategory',
          label: l('Categoría', 'Category', 'Categoria'),
          type: 'relationship',
          relationTo: 'categories',
          filterOptions: ({ data }) =>
            data?.site ? { site: { equals: typeof data.site === 'object' ? data.site.id : data.site } } : true,
          admin: {
            condition: (_, block) => block?.autoFrom === 'category',
            components: { Field: '/admin/categories/CategoryField#CategoryField' },
          },
        },
        {
          name: 'autoTemplate',
          label: l('Solo de la plantilla', 'Only of template', 'Somente do modelo'),
          type: 'relationship',
          relationTo: 'templates',
        },
        {
          name: 'autoLimit',
          label: l('Cuántas, como máximo', 'How many, at most', 'Quantas, no máximo'),
          type: 'number',
          min: 1,
          max: 48,
          defaultValue: 8,
        },
      ],
    },
    {
      name: 'pages',
      label: l('Páginas', 'Pages', 'Páginas'),
      type: 'relationship',
      relationTo: 'pages',
      hasMany: true,
      maxRows: 24,
      // Solo páginas del mismo sitio: cada mercado enlaza su propio contenido.
      filterOptions: ({ data }) =>
        data?.site ? { site: { equals: typeof data.site === 'object' ? data.site.id : data.site } } : true,
      admin: {
        condition: (_, block) => block?.source !== 'auto',
        description: l(
          'Se muestran en este orden. Solo páginas publicadas de este sitio.',
          'Shown in this order. Only published pages of this site.',
          'Exibidas nesta ordem. Apenas páginas publicadas deste site.',
        ),
      },
    },
    button('more', l('Enlace «ver todos» (opcional)', '"View all" link (optional)', 'Link «ver todos» (opcional)')),
  ],
  project: (block, context) => {
    const items = read.list(block.pages).flatMap(page => {
      if (!page || typeof page !== 'object' || !page.path) return []
      return context.draft || page._status === 'published' ? [card(page, context)] : []
    })
    if (!items.length) return null
    return {
      ...read.titled(block),
      text: read.str(block.text),
      style: block.style === 'posts' ? 'posts' : 'tours',
      layout: block.layout === 'carousel' ? 'carousel' : 'grid',
      badge: read.str(block.badge),
      items,
      more: read.link(block.more),
    }
  },
})
