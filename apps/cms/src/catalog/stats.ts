import { iconNames, type IconName } from '../../../../packages/contracts/content.ts'
import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

const isIcon = (value: unknown): value is IconName => (iconNames as readonly unknown[]).includes(value)

/** Cifras destacadas, cada una con su icono. */
export const stats = define<'stats'>({
  label: l('Cifras', 'Stats', 'Números'),
  fields: [
    title,
    rows(
      'items',
      l('Cifras', 'Stats', 'Números'),
      l('Cifra', 'Stat', 'Número'),
      [
        {
          type: 'row',
          fields: [
            text('value', l('Valor', 'Value', 'Valor'), { required: true }),
            text('label', l('Etiqueta', 'Label', 'Rótulo'), { required: true }),
            { name: 'icon', label: l('Icono', 'Icon', 'Ícone'), type: 'select', options: [...iconNames] },
          ],
        },
        text('text', l('Descripción', 'Description', 'Descrição')),
      ],
      8,
    ),
  ],
  project: block => {
    const items = read.list(block.items).flatMap(item => {
      const value = read.str(item.value)
      const label = read.str(item.label)
      if (!value || !label) return []
      return [{ value, label, text: read.str(item.text), icon: isIcon(item.icon) ? item.icon : undefined }]
    })
    return items.length ? { ...read.titled(block), items } : null
  },
})
