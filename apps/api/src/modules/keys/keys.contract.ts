import { createRequire } from 'node:module'
import type { KeyItem, NewKey } from '@platform/contracts/client'
import { Ajv2020 } from 'ajv/dist/2020.js'

export type { KeyItem, NewKey }

/** Lo que una clave puede permitir. */
export type Scope = KeyItem['scopes'][number]

export const openapi = createRequire(import.meta.url)('@platform/contracts/keys-v1.openapi.json')

export const validateNewKey = new Ajv2020({ strict: true, allowUnionTypes: true }).compile<NewKey>(
  openapi.components.schemas.NewKey,
)
