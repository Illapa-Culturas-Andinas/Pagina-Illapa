import { createRequire } from 'node:module'
import type { Inquiry } from '@platform/contracts/content'
import { Ajv2020 } from 'ajv/dist/2020.js'

export type { Inquiry }

/** Una consulta tal como la ve el panel: solo lo que escribió la persona. */
export interface InquiryItem {
  id: string
  siteId: string
  name: string
  email: string
  message: string
  createdAt: string
}

export const openapi = createRequire(import.meta.url)('@platform/contracts/inquiry-v1.openapi.json')
const ajv = new Ajv2020({ allErrors: false, strict: true })
export const validateInquiry = ajv.compile<Inquiry>(openapi.components.schemas.Inquiry)
