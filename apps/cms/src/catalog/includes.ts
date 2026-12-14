import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { intro, lines, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Qué incluye el servicio y qué no. */
export const includes = define<'includes'>({
  label: l('Incluye / no incluye', 'Included / not included', 'Inclui / não inclui'),
  fields: [
    title,
    intro,
    lines('included', l('Incluye', 'Included', 'Inclui')),
    lines('excluded', l('No incluye', 'Not included', 'Não inclui')),
  ],
  project: block => {
    const included = read.lines(block.included)
    const excluded = read.lines(block.excluded)
    if (!included.length && !excluded.length) return null
    return { ...read.titled(block), text: read.str(block.text), included, excluded }
  },
})
