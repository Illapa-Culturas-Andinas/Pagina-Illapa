import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { button, image, intro, longText, rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Destacados con imagen: como mosaico con el texto sobre la foto o como tarjetas con enlace. */
export const features = define<'features'>({
  label: l('Destacados', 'Features', 'Destaques'),
  fields: [
    title,
    intro,
    {
      name: 'style',
      label: l('Presentación', 'Presentation', 'Apresentação'),
      type: 'select',
      defaultValue: 'overlay',
      required: true,
      options: [
        {
          value: 'overlay',
          label: l('Mosaico: texto sobre la imagen', 'Mosaic: text over the image', 'Mosaico: texto sobre a imagem'),
        },
        {
          value: 'cards',
          label: l('Tarjetas en carrusel, con enlace', 'Carousel cards, with link', 'Cartões em carrossel, com link'),
        },
      ],
    },
    rows(
      'items',
      l('Destacados', 'Features', 'Destaques'),
      l('Destacado', 'Feature', 'Destaque'),
      [
        text('title', l('Título', 'Title', 'Título'), { required: true }),
        longText('text', l('Texto', 'Text', 'Texto')),
        image('mosaic'),
        button('link', l('Enlace (opcional)', 'Link (optional)', 'Link (opcional)')),
      ],
      12,
    ),
  ],
  project: (block, context) => {
    const items = read.list(block.items).flatMap(item => {
      const name = read.str(item.title)
      if (!name) return []
      return [
        {
          title: name,
          text: read.str(item.text),
          image: read.image(item.image, context, block.style === 'cards' ? 'card' : 'mosaic'),
          link: read.link(item.link),
        },
      ]
    })
    if (!items.length) return null
    return {
      ...read.titled(block),
      text: read.str(block.text),
      style: block.style === 'cards' ? 'cards' : 'overlay',
      items,
    }
  },
})
