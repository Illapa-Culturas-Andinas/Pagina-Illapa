import { createRequire } from 'node:module'
import { Ajv2020 } from 'ajv/dist/2020.js'

/** Un mensaje para el asistente, con la página sobre la que se trabaja si la hay. */
export interface Message {
  text: string
  pageId?: number
}

/** Quien usa el asistente y el permiso de minutos con el que este actúa en el CMS en su nombre. */
export interface Caller {
  userId: string
  role: string
  delegation: string
}

export type Action = 'list' | 'create' | 'read' | 'message'

export const openapi = createRequire(import.meta.url)('@platform/contracts/assistant-v1.openapi.json')
const ajv = new Ajv2020({ allErrors: false, strict: true })
export const validateMessage = ajv.compile<Message>(openapi.components.schemas.Message)
