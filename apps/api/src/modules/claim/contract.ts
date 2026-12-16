import { readFileSync } from 'node:fs'
import { Ajv2020 } from 'ajv/dist/2020.js'

/** Una hoja de reclamación tal como la escribe el consumidor. */
export interface Claim {
  siteId: string
  language: 'en' | 'es' | 'pt'
  firstName: string
  lastName: string
  documentType: 'dni' | 'ce' | 'passport'
  documentNumber: string
  email: string
  phone: string
  address: string
  guardian?: string
  /** claim = reclamo (sobre el producto o servicio); complaint = queja (sobre la atención). */
  kind: 'claim' | 'complaint'
  goodType: 'product' | 'service'
  service: string
  amount?: string
  tripDate?: string
  detail: string
  request: string
  accepted: true
  website: string
}

/** Una hoja ya registrada en el libro. */
export interface ClaimRecord {
  id: string
  number: string
  createdAt: string
  claim: Claim
  response?: string
  respondedAt?: string
  mail: 'pending' | 'sent' | 'failed'
}

export const openapi = JSON.parse(
  readFileSync(new URL('../../../../../packages/contracts/claim-v1.openapi.json', import.meta.url), 'utf8'),
)
const ajv = new Ajv2020({ allErrors: false, strict: true })
export const validateClaim = ajv.compile<Claim>(openapi.components.schemas.Claim)
export const validateAnswer = ajv.compile<{ text: string }>(openapi.components.schemas.Answer)
