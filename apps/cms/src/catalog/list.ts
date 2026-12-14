import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { lines, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Lista corta de elementos (lugares que se visitan, qué llevar…). */
export const listComponent = define<'list'>({
  label: l('Lista', 'List', 'Lista'),
  fields: [title, lines('items', l('Elementos', 'Items', 'Itens'))],
  project: block => {
    const items = read.lines(block.items)
    return items.length ? { ...read.titled(block), items } : null
  },
})
