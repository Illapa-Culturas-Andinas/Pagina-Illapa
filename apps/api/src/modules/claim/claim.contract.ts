import { createRequire } from 'node:module'
import type { Claim, ClaimRecord } from '@platform/contracts/content'
import { Ajv2020 } from 'ajv/dist/2020.js'

/** Los tipos de la hoja y del registro son los del contrato compartido. */
export type { Claim, ClaimRecord }

export const openapi = createRequire(import.meta.url)('@platform/contracts/claim-v1.openapi.json')
const ajv = new Ajv2020({ allErrors: false, strict: true })
export const validateClaim = ajv.compile<Claim>(openapi.components.schemas.Claim)
export const validateAnswer = ajv.compile<{ text: string }>(openapi.components.schemas.Answer)
