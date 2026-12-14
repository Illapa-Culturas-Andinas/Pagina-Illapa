import type { Tab } from 'payload'
import { l } from '../../../shared/i18n.ts'
import { link } from './link.ts'

/** Cabecera: enlaces secundarios y botón destacado. */
export const header: Tab = {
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
}
