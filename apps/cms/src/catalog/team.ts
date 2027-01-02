import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { image, rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Equipo: las personas de la empresa, cada una con su foto, su nombre y su cargo. */
export const team = define<'team'>({
  label: l('Equipo', 'Team', 'Equipe'),
  fields: [
    title,
    rows(
      'items',
      l('Personas', 'People', 'Pessoas'),
      l('Persona', 'Person', 'Pessoa'),
      [
        {
          type: 'row',
          fields: [
            text('name', l('Nombre', 'Name', 'Nome'), { required: true }),
            text('role', l('Cargo', 'Role', 'Cargo')),
          ],
        },
        image('portrait', 'image', l('Foto', 'Photo', 'Foto')),
      ],
      60,
    ),
  ],
  project: (block, context) => {
    const items = read.list(block.items).flatMap(item => {
      const name = read.str(item.name)
      return name ? [{ name, role: read.str(item.role), image: read.image(item.image, context, 'portrait') }] : []
    })
    return items.length ? { ...read.titled(block), items } : null
  },
})
