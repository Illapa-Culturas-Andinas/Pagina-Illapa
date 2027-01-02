import type { Tab } from 'payload'
import { image } from '../../../catalog/shared/fields.ts'
import { l } from '../../../shared/i18n.ts'
import { link } from './link.ts'

/** Menú principal, con sus submenús. */
export const menu: Tab = {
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
            image(
              'card',
              'image',
              l('Imagen del submenú (opcional)', 'Submenu image (optional)', 'Imagem do submenu (opcional)'),
            ),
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
}
