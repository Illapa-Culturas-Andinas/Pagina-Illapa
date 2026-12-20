import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { intro, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Identificador del lugar en cada fuente: el «place ID» de Google y el número de la ficha en Tripadvisor. */
const placeId = { google: /^[A-Za-z0-9_-]{10,255}$/, tripadvisor: /^\d{1,12}$/ }

/**
 * Reseñas de Google Maps o de Tripadvisor. Aquí solo se guarda de qué lugar son: la web las pide
 * a la API en el momento, porque las condiciones de las dos fuentes no dejan guardarlas ni
 * elegirlas. El lugar debe estar además permitido en la configuración de la API.
 */
export const reviews = define<'reviews'>({
  label: l('Reseñas', 'Reviews', 'Avaliações'),
  fields: [
    title,
    intro,
    {
      type: 'row',
      fields: [
        {
          name: 'source',
          label: l('Fuente', 'Source', 'Fonte'),
          type: 'select',
          defaultValue: 'google',
          required: true,
          options: [
            { value: 'google', label: 'Google Maps' },
            { value: 'tripadvisor', label: 'Tripadvisor' },
          ],
        },
        text('place', l('Identificador del lugar', 'Place identifier', 'Identificador do lugar'), {
          admin: {
            description: l(
              'En Google, el «place ID» (empieza por ChIJ). En Tripadvisor, el número que sigue a «-d» en la dirección de la ficha.',
              'On Google, the place ID (starts with ChIJ). On Tripadvisor, the number after "-d" in the listing address.',
              'No Google, o «place ID» (começa com ChIJ). No Tripadvisor, o número depois de «-d» no endereço da ficha.',
            ),
          },
        }),
        {
          name: 'count',
          label: l('Cuántas mostrar', 'How many to show', 'Quantas mostrar'),
          type: 'number',
          min: 1,
          max: 10,
          defaultValue: 5,
          admin: {
            description: l(
              'Google entrega 5 como máximo.',
              'Google returns 5 at most.',
              'O Google entrega no máximo 5.',
            ),
          },
        },
      ],
    },
  ],
  project: block => {
    const source = block.source === 'tripadvisor' ? 'tripadvisor' : 'google'
    const place = read.str(block.place)
    if (!place || !placeId[source].test(place)) return null
    const count = Math.round(read.num(block.count) ?? 5)
    return { ...read.titled(block), text: read.str(block.text), source, place, count: Math.min(10, Math.max(1, count)) }
  },
})
