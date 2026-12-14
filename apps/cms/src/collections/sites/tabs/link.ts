import type { Field } from 'payload'
import { l } from '../../../shared/i18n.ts'

/** Par texto + enlace que comparten el menú, la cabecera y el pie. */
export const link: Field[] = [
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
