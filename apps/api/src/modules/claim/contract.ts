import { readFileSync } from 'node:fs'
import type { Claim, ClaimRecord } from '@platform/contracts/content'
import { Ajv2020 } from 'ajv/dist/2020.js'

/** Los tipos de la hoja y del registro son los del contrato compartido. */
export type { Claim, ClaimRecord }

export const openapi = JSON.parse(
  readFileSync(new URL('../../../../../packages/contracts/claim-v1.openapi.json', import.meta.url), 'utf8'),
)
const ajv = new Ajv2020({ allErrors: false, strict: true })
export const validateClaim = ajv.compile<Claim>(openapi.components.schemas.Claim)
export const validateAnswer = ajv.compile<{ text: string }>(openapi.components.schemas.Answer)
