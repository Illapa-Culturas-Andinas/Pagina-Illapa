import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { image, rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Fila de logotipos: certificaciones, socios, medios de pago… */
export const logos = define<'logos'>({
  label: l('Logotipos', 'Logos', 'Logotipos'),
  fields: [
    title,
    rows(
      'items',
      l('Logotipos', 'Logos', 'Logotipos'),
      l('Logotipo', 'Logo', 'Logotipo'),
      [text('name', l('Nombre', 'Name', 'Nome'), { required: true }), image('logo')],
      24,
    ),
  ],
  project: (block, context) => {
    const items = read.list(block.items).flatMap(item => {
      const name = read.str(item.name)
      return name ? [{ name, image: read.image(item.image, context, 'logo') }] : []
    })
    return items.length ? { ...read.titled(block), items } : null
  },
})
