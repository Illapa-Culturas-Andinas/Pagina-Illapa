import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { longText, text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Mapa con un lugar marcado, por sus coordenadas. */
export const map = define<'map'>({
  label: l('Mapa', 'Map', 'Mapa'),
  fields: [
    title,
    longText('text', l('Texto', 'Text', 'Texto')),
    {
      type: 'row',
      fields: [
        {
          name: 'latitude',
          label: l('Latitud', 'Latitude', 'Latitude'),
          type: 'number',
          min: -90,
          max: 90,
          admin: { step: 0.0001 },
        },
        {
          name: 'longitude',
          label: l('Longitud', 'Longitude', 'Longitude'),
          type: 'number',
          min: -180,
          max: 180,
          admin: { step: 0.0001 },
        },
        { name: 'zoom', label: 'Zoom', type: 'number', min: 3, max: 17, defaultValue: 11 },
      ],
    },
    text('label', l('Nombre del lugar', 'Place name', 'Nome do lugar')),
  ],
  project: block => {
    const latitude = read.num(block.latitude)
    const longitude = read.num(block.longitude)
    if (latitude === undefined || longitude === undefined) return null
    return {
      ...read.titled(block),
      text: read.str(block.text),
      latitude,
      longitude,
      zoom: read.num(block.zoom) ?? 11,
      label: read.str(block.label),
    }
  },
})
