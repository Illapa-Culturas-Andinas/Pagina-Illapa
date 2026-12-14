import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Datos libres definidos desde el panel: cada fila es un dato con su etiqueta, sin tocar el código. */
export const dataList = define<'data-list'>({
  label: l('Datos personalizados', 'Custom data', 'Dados personalizados'),
  fields: [
    title,
    rows(
      'items',
      l('Datos', 'Data', 'Dados'),
      l('Dato', 'Item', 'Dado'),
      [
        {
          type: 'row',
          fields: [
            text('label', l('Etiqueta', 'Label', 'Rótulo'), { required: true }),
            text('value', l('Valor', 'Value', 'Valor'), { required: true }),
          ],
        },
      ],
      30,
    ),
  ],
  project: block => {
    const items = read.list(block.items).flatMap(item => {
      const label = read.str(item.label)
      const value = read.str(item.value)
      return label && value ? [{ label, value }] : []
    })
    return items.length ? { ...read.titled(block), items } : null
  },
})
