import { createRequire } from 'node:module'
import { Ajv2020 } from 'ajv/dist/2020.js'
import type { SpeedQuery } from './pagespeed.client.js'

export const openapi = createRequire(import.meta.url)('@platform/contracts/seo-v1.openapi.json')

/** Los parámetros, tal como los describe el contrato: desconocidos o mal formados se rechazan. */
function queryOf<Query>(path: string) {
  const parameters = openapi.paths[path].get.parameters as { name: string; required?: boolean; schema: object }[]
  return new Ajv2020({ strict: true, coerceTypes: true, useDefaults: true, strictTypes: false }).compile<Query>({
    type: 'object',
    additionalProperties: false,
    required: parameters.filter(parameter => parameter.required).map(parameter => parameter.name),
    properties: Object.fromEntries(parameters.map(({ name, schema }) => [name, schema])),
  })
}

export const validateOverview = queryOf<{ days: number }>('/v1/seo/overview')
export const validateSpeed = queryOf<SpeedQuery>('/v1/seo/speed')
