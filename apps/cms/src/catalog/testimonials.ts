import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { image, intro, longText, rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Opiniones de viajeros, con valoración de 1 a 5. */
export const testimonials = define<'testimonials'>({
  label: l('Testimonios', 'Testimonials', 'Depoimentos'),
  fields: [
    title,
    intro,
    rows(
      'items',
      l('Testimonios', 'Testimonials', 'Depoimentos'),
      l('Testimonio', 'Testimonial', 'Depoimento'),
      [
        longText('quote', l('Testimonio', 'Quote', 'Depoimento'), { required: true }),
        {
          type: 'row',
          fields: [
            text('author', l('Autor', 'Author', 'Autor'), { required: true }),
            text('origin', l('País o ciudad', 'Country or city', 'País ou cidade')),
            {
              name: 'rating',
              label: l('Valoración (1 a 5)', 'Rating (1 to 5)', 'Avaliação (1 a 5)'),
              type: 'number',
              min: 1,
              max: 5,
            },
          ],
        },
        image('portrait', 'image', l('Foto', 'Photo', 'Foto')),
      ],
      12,
    ),
  ],
  project: (block, context) => {
    const items = read.list(block.items).flatMap(item => {
      const quote = read.str(item.quote)
      const author = read.str(item.author)
      if (!quote || !author) return []
      const rating = read.num(item.rating)
      return [
        {
          quote,
          author,
          origin: read.str(item.origin),
          rating: rating ? Math.min(5, Math.max(1, Math.round(rating))) : undefined,
          image: read.image(item.image, context, 'portrait'),
        },
      ]
    })
    return items.length ? { ...read.titled(block), text: read.str(block.text), items } : null
  },
})
