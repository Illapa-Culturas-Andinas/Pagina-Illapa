import type { Tab } from 'payload'
import { l } from '../../../shared/i18n.ts'
import { link } from './link.ts'

/** Pie de página. */
export const footer: Tab = {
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
}
