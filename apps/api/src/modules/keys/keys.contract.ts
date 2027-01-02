import { createRequire } from 'node:module'
import type { KeyItem, KeySignal, KeyUse, NewKey } from '@platform/contracts/client'
import { Ajv2020 } from 'ajv/dist/2020.js'

export type { KeyItem, KeySignal, KeyUse, NewKey }

/** Lo que una clave puede permitir. */
export type Scope = KeyItem['scopes'][number]

export const openapi = createRequire(import.meta.url)('@platform/contracts/keys-v1.openapi.json')

export const validateNewKey = new Ajv2020({ strict: true, allowUnionTypes: true }).compile<NewKey>(
  openapi.components.schemas.NewKey,
)

export interface UsesQuery {
  days: number
  keyId?: string
}

export const validateUses = new Ajv2020({ strict: true, coerceTypes: true, useDefaults: true }).compile<UsesQuery>({
  type: 'object',
  additionalProperties: false,
  properties: Object.fromEntries(
    openapi.paths['/v1/keys/uses'].get.parameters.map((one: { name: string; schema: object }) => [
      one.name,
      one.schema,
    ]),
  ),
})
