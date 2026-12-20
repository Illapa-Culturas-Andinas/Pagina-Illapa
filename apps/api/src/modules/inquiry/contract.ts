import { readFileSync } from 'node:fs'
import type { Inquiry } from '@platform/contracts/content'
import { Ajv2020 } from 'ajv/dist/2020.js'

export type { Inquiry }

export const openapi = JSON.parse(
  readFileSync(new URL('../../../../../packages/contracts/inquiry-v1.openapi.json', import.meta.url), 'utf8'),
)
const ajv = new Ajv2020({ allErrors: false, strict: true })
export const validateInquiry = ajv.compile<Inquiry>(openapi.components.schemas.Inquiry)
