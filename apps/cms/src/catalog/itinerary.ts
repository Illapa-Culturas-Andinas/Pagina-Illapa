import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { images, longText, rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Itinerario día a día: resumen, descripción, datos de la ruta e imágenes de cada día. */
export const itinerary = define<'itinerary'>({
  label: l('Itinerario', 'Itinerary', 'Itinerário'),
  fields: [
    title,
    rows('days', l('Días', 'Days', 'Dias'), l('Día', 'Day', 'Dia'), [
      text('title', l('Título del día', 'Day title', 'Título do dia'), { required: true }),
      text('summary', l('Resumen', 'Summary', 'Resumo'), {
        admin: {
          description: l(
            'Una o dos frases para el resumen del itinerario.',
            'One or two sentences for the itinerary summary.',
            'Uma ou duas frases para o resumo do itinerário.',
          ),
        },
      }),
      longText('description', l('Descripción', 'Description', 'Descrição')),
      {
        type: 'row',
        fields: [
          text('meals', l('Comidas', 'Meals', 'Refeições')),
          text('accommodation', l('Alojamiento', 'Accommodation', 'Hospedagem')),
          text('altitude', l('Altitud', 'Altitude', 'Altitude')),
        ],
      },
      images('card', 'images', l('Imágenes', 'Images', 'Imagens'), 6),
    ]),
    { name: 'otm', type: 'ui', admin: { components: { Field: '/admin/otm/OtmItineraries#OtmItineraries' } } },
  ],
  project: (block, context) => {
    const days = read.list(block.days).flatMap(day => {
      const name = read.str(day.title)
      if (!name) return []
      return [
        {
          title: name,
          summary: read.str(day.summary),
          description: read.str(day.description),
          meals: read.str(day.meals),
          accommodation: read.str(day.accommodation),
          altitude: read.str(day.altitude),
          images: read.images(day.images, context, 'card'),
        },
      ]
    })
    return days.length ? { ...read.titled(block), days } : null
  },
})
