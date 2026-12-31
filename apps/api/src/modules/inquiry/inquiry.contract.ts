import { createRequire } from 'node:module'
import type { Inquiry, InquirySource } from '@platform/contracts/content'
import { Ajv2020 } from 'ajv/dist/2020.js'

export type { Inquiry }

/** Una consulta ya guardada: la que envió la web o, con `partner`, otra empresa. */
export type StoredInquiry = Inquiry & Pick<InquiryItem, 'partner'>

/** Una consulta tal como la ve el panel: lo que escribió la persona y desde qué página. */
export interface InquiryItem {
  id: string
  siteId: string
  name: string
  email: string
  message: string
  source?: InquirySource
  /** Empresa que la envió con su clave de API; sin ella, llegó por la web. */
  partner?: string
  createdAt: string
}

export const openapi = createRequire(import.meta.url)('@platform/contracts/inquiry-v1.openapi.json')
const ajv = new Ajv2020({ allErrors: false, strict: true })
ajv.addSchema(openapi.components.schemas.Source, '#/components/schemas/Source')
export const validateInquiry = ajv.compile<Inquiry>(openapi.components.schemas.Inquiry)
