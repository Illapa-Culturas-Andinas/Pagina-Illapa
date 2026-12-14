import { l } from '../shared/i18n.ts'
import { facts } from './shared/card.ts'
import { define } from './shared/define.ts'
import { currency, text } from './shared/fields.ts'

/** Datos del tour: duración, precio, grupo, altitud y dificultad. Alimentan también sus tarjetas. */
export const tourFacts = define<'tour-facts'>({
  label: l('Datos del tour', 'Tour facts', 'Dados do passeio'),
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'days', label: l('Días', 'Days', 'Dias'), type: 'number', min: 1, max: 365 },
        { name: 'nights', label: l('Noches', 'Nights', 'Noites'), type: 'number', min: 0, max: 365 },
        { name: 'priceFrom', label: l('Precio desde', 'Price from', 'Preço a partir de'), type: 'number', min: 0 },
        currency,
      ],
    },
    {
      type: 'row',
      fields: [
        text('groupSize', l('Tamaño del grupo', 'Group size', 'Tamanho do grupo')),
        text('maxAltitude', l('Altitud máxima', 'Max altitude', 'Altitude máxima')),
        text('difficulty', l('Dificultad', 'Difficulty', 'Dificuldade')),
      ],
    },
    text('route', l('Recorrido', 'Route', 'Roteiro')),
  ],
  project: block => {
    const value = facts(block)
    return value.days || value.priceFrom || value.route ? value : null
  },
})
