import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { button, currency, longText, rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Precios por tamaño de grupo, con botón de reserva. */
export const pricing = define<'pricing'>({
  label: l('Precios', 'Pricing', 'Preços'),
  fields: [
    title,
    longText('text', l('Texto', 'Text', 'Texto')),
    currency,
    rows(
      'rows',
      l('Precios', 'Prices', 'Preços'),
      l('Precio', 'Price', 'Preço'),
      [
        {
          type: 'row',
          fields: [
            text('label', l('Concepto', 'Item', 'Item'), {
              required: true,
              admin: {
                description: l(
                  'Por ejemplo: 2 personas, 3 a 5 personas…',
                  'For example: 2 people, 3 to 5 people…',
                  'Por exemplo: 2 pessoas, 3 a 5 pessoas…',
                ),
              },
            }),
            {
              name: 'price',
              label: l('Precio por persona', 'Price per person', 'Preço por pessoa'),
              type: 'number',
              min: 0,
              required: true,
            },
            text('note', l('Nota', 'Note', 'Nota')),
          ],
        },
      ],
      12,
    ),
    button('button', l('Botón de reserva', 'Booking button', 'Botão de reserva')),
  ],
  project: block => {
    const prices = read.list(block.rows).flatMap(row => {
      const label = read.str(row.label)
      const price = read.num(row.price)
      return label && price !== undefined ? [{ label, price, note: read.str(row.note) }] : []
    })
    if (!prices.length) return null
    return {
      ...read.titled(block),
      text: read.str(block.text),
      currency: read.str(block.currency) ?? 'USD',
      rows: prices,
      button: read.link(block.button),
    }
  },
})
