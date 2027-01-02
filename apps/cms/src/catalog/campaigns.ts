import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { button, currency, image, intro, lines, rows, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Número entero positivo; lo demás no sale del CMS. */
const count = (value: unknown) => {
  const number = read.num(value)
  return number && number > 0 ? Math.round(number) : undefined
}

/** Fecha guardada por el panel (ISO completo) reducida al día: AAAA-MM-DD. */
const day = (value: unknown) => {
  const date = read.str(value)
  return date && /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : undefined
}

/**
 * Campañas activas: paquetes con salida fija, precio por persona, servicios incluidos,
 * disponibilidad y valoración, cada uno con un botón principal y otro secundario.
 */
export const campaigns = define<'campaigns'>({
  label: l('Campañas', 'Campaigns', 'Campanhas'),
  fields: [
    title,
    intro,
    rows(
      'items',
      l('Campañas', 'Campaigns', 'Campanhas'),
      l('Campaña', 'Campaign', 'Campanha'),
      [
        image('card', 'image', l('Imagen de impacto', 'Hero image', 'Imagem de impacto')),
        {
          type: 'row',
          fields: [
            text('name', l('Nombre del paquete', 'Package name', 'Nome do pacote'), { required: true }),
            text('badge', l('Etiqueta comercial', 'Sales tag', 'Etiqueta comercial'), {
              admin: {
                description: l(
                  'Por ejemplo: Oferta, Últimos cupos, Nuevo.',
                  'For example: Offer, Last spots, New.',
                  'Por exemplo: Oferta, Últimas vagas, Novo.',
                ),
              },
            }),
          ],
        },
        text('destinations', l('Destinos principales', 'Main destinations', 'Destinos principais'), {
          admin: {
            description: l(
              'Por ejemplo: Cusco · Valle Sagrado · Machu Picchu',
              'For example: Cusco · Sacred Valley · Machu Picchu',
              'Por exemplo: Cusco · Vale Sagrado · Machu Picchu',
            ),
          },
        }),
        {
          type: 'row',
          fields: [
            { name: 'days', label: l('Días', 'Days', 'Dias'), type: 'number', min: 1 },
            { name: 'nights', label: l('Noches', 'Nights', 'Noites'), type: 'number', min: 0 },
            {
              name: 'departure',
              label: l('Fecha de salida', 'Departure date', 'Data de saída'),
              type: 'date',
              admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' } },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'price',
              label: l('Precio por persona', 'Price per person', 'Preço por pessoa'),
              type: 'number',
              min: 0,
            },
            currency,
            text('modality', l('Modalidad', 'Mode', 'Modalidade'), {
              admin: {
                description: l(
                  'Por ejemplo: Grupal, Privado.',
                  'For example: Group, Private.',
                  'Por exemplo: Em grupo, Privado.',
                ),
              },
            }),
          ],
        },
        {
          type: 'row',
          fields: [
            text('availability', l('Disponibilidad', 'Availability', 'Disponibilidade'), {
              admin: {
                description: l(
                  'Por ejemplo: Quedan 6 cupos.',
                  'For example: 6 spots left.',
                  'Por exemplo: Restam 6 vagas.',
                ),
              },
            }),
            {
              name: 'rating',
              label: l('Valoración (1 a 5)', 'Rating (1 to 5)', 'Avaliação (1 a 5)'),
              type: 'number',
              min: 1,
              max: 5,
            },
          ],
        },
        lines('included', l('Servicios incluidos', 'Included services', 'Serviços incluídos')),
        button('primary', l('Botón principal', 'Main button', 'Botão principal')),
        button('secondary', l('Botón secundario', 'Secondary button', 'Botão secundário')),
      ],
      12,
    ),
  ],
  project: (block, context) => {
    const items = read.list(block.items).flatMap(item => {
      const name = read.str(item.name)
      if (!name) return []
      const price = read.num(item.price)
      const rating = read.num(item.rating)
      const nights = read.num(item.nights)
      return [
        {
          name,
          image: read.image(item.image, context, 'card'),
          badge: read.str(item.badge),
          destinations: read.str(item.destinations),
          days: count(item.days),
          nights: nights !== undefined && nights >= 0 ? Math.round(nights) : undefined,
          departure: day(item.departure),
          price: price !== undefined && price > 0 ? price : undefined,
          currency: read.str(item.currency) ?? 'USD',
          included: read.lines(item.included),
          modality: read.str(item.modality),
          availability: read.str(item.availability),
          rating: rating ? Math.round(Math.min(5, Math.max(1, rating)) * 10) / 10 : undefined,
          primary: read.link(item.primary),
          secondary: read.link(item.secondary),
        },
      ]
    })
    return items.length ? { ...read.titled(block), text: read.str(block.text), items } : null
  },
})
