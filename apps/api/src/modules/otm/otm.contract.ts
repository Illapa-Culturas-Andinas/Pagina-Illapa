import { createRequire } from 'node:module'
import type { OtmItinerariesPage, OtmItinerary } from '@platform/contracts/client'
import { Ajv2020 } from 'ajv/dist/2020.js'

export type { OtmItinerariesPage, OtmItinerary }

/** Lo que pide el panel: en qué idioma, qué parte del nombre y desde dónde seguir. */
export interface ItinerariesQuery {
  language: 'es' | 'en' | 'pt'
  search?: string
  after?: string
  limit: number
}

export const openapi = createRequire(import.meta.url)('@platform/contracts/otm-v1.openapi.json')

const parameters = openapi.paths['/v1/otm/itineraries'].get.parameters as {
  name: string
  required?: boolean
  schema: object
}[]

/** Los parámetros, tal como los describe el contrato: desconocidos o mal formados se rechazan. */
export const validateQuery = new Ajv2020({
  strict: true,
  coerceTypes: true,
  useDefaults: true,
}).compile<ItinerariesQuery>({
  type: 'object',
  additionalProperties: false,
  required: parameters.filter(parameter => parameter.required).map(parameter => parameter.name),
  properties: Object.fromEntries(parameters.map(({ name, schema }) => [name, schema])),
})
