import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { image, linkFields, longText, rows, smallImage, text } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Portada de la página: imagen a todo el ancho, título y hasta tres botones. */
export const hero = define<'hero'>({
  label: l('Portada', 'Hero', 'Capa'),
  fields: [
    text('heading', l('Título', 'Heading', 'Título')),
    longText('text', l('Texto', 'Text', 'Texto')),
    image('hero'),
    smallImage('hero'),
    rows('buttons', l('Botones', 'Buttons', 'Botões'), l('Botón', 'Button', 'Botão'), linkFields(true), 3),
  ],
  project: (block, context) => {
    const heading = read.str(block.heading)
    if (!heading) return null
    return {
      heading,
      text: read.str(block.text),
      image: read.image(block.image, context, 'hero', block.smallImage),
      buttons: read.links(block.buttons),
    }
  },
})
