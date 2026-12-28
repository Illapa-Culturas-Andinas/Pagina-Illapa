import { createRequire } from 'node:module'
import type { Lead, LeadsPage } from '@platform/contracts/client'
import { Ajv2020 } from 'ajv/dist/2020.js'

export type { Lead, LeadsPage }

/** Lo que pide el CRM: desde dónde seguir, de qué mercado y cuántos leads. */
export interface LeadsQuery {
  after?: string
  siteId?: string
  limit: number
}

export const openapi = createRequire(import.meta.url)('@platform/contracts/leads-v1.openapi.json')

const parameters = openapi.paths['/v1/leads'].get.parameters as { name: string; schema: object }[]

/** Los parámetros, tal como los describe el contrato: desconocidos o mal formados se rechazan. */
export const validateQuery = new Ajv2020({ strict: true, coerceTypes: true, useDefaults: true }).compile<LeadsQuery>({
  type: 'object',
  additionalProperties: false,
  properties: Object.fromEntries(parameters.map(({ name, schema }) => [name, schema])),
})
