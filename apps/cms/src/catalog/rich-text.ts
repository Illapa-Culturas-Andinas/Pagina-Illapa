import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { title } from './shared/fields.ts'
import { richText } from './shared/richText.ts'
import * as read from './shared/values.ts'

/** Texto con formato: párrafos, títulos, listas, citas y enlaces. */
export const richTextComponent = define<'rich-text'>({
  label: l('Texto', 'Text', 'Texto'),
  fields: [title, { name: 'body', label: l('Contenido', 'Content', 'Conteúdo'), type: 'richText' }],
  project: block => {
    const body = richText(block.body)
    return body.length ? { ...read.titled(block), body } : null
  },
})
