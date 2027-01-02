import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { image, text } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Una imagen con su pie. */
export const imageComponent = define<'image'>({
  label: l('Imagen', 'Image', 'Imagem'),
  fields: [image('full'), text('caption', l('Pie de imagen', 'Caption', 'Legenda'))],
  project: (block, context) => {
    const value = read.image(block.image, context, 'full')
    return value ? { image: value, caption: read.str(block.caption) } : null
  },
})
