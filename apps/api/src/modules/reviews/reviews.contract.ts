import { createRequire } from 'node:module'
import type { Review, ReviewsPage } from '@platform/contracts/client'
import { Ajv2020 } from 'ajv/dist/2020.js'

export type { Review, ReviewsPage }
export type Place = ReviewsPage['place']
export type Source = ReviewsPage['source']

/** Lo que se pide: de qué fuente, qué lugar, en qué idioma y cuántas reseñas. */
export interface ReviewsQuery {
  source: Source
  place: string
  language: 'en' | 'es' | 'pt'
  count: number
}

export const openapi = createRequire(import.meta.url)('@platform/contracts/reviews-v1.openapi.json')

const ajv = new Ajv2020({
  allErrors: false,
  strict: true,
  coerceTypes: true,
  useDefaults: true,
  formats: { uri: true, 'date-time': true },
})
for (const [name, schema] of Object.entries(openapi.components.schemas))
  ajv.addSchema(schema as object, `#/components/schemas/${name}`)

const parameters = openapi.paths['/v1/reviews'].get.parameters as {
  in: string
  name: string
  required?: boolean
  schema: object
}[]
const inQuery = parameters.filter(parameter => parameter.in === 'query')

/** La consulta, tal como la describe el contrato: parámetros desconocidos o mal formados se rechazan. */
export const validateQuery = ajv.compile<ReviewsQuery>({
  type: 'object',
  additionalProperties: false,
  required: inQuery.filter(parameter => parameter.required).map(parameter => parameter.name),
  properties: Object.fromEntries(inQuery.map(parameter => [parameter.name, parameter.schema])),
})
