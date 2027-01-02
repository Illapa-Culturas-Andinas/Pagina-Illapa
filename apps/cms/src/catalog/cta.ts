import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { button, image, longText, smallImage, text } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Llamada a la acción: una franja con título, texto y un botón. */
export const cta = define<'cta'>({
  label: l('Llamada a la acción', 'Call to action', 'Chamada para ação'),
  fields: [
    text('heading', l('Título', 'Heading', 'Título')),
    longText('text', l('Texto', 'Text', 'Texto')),
    button('button', l('Botón', 'Button', 'Botão')),
    image('banner', 'image', l('Imagen de fondo', 'Background image', 'Imagem de fundo')),
    smallImage('banner'),
  ],
  project: (block, context) => {
    const heading = read.str(block.heading)
    if (!heading) return null
    return {
      heading,
      text: read.str(block.text),
      button: read.link(block.button),
      image: read.image(block.image, context, 'banner', block.smallImage),
    }
  },
})
