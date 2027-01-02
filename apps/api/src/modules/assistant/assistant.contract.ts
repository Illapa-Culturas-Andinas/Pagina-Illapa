import { createRequire } from 'node:module'
import { Ajv2020 } from 'ajv/dist/2020.js'

/** Un mensaje para el asistente, con la página sobre la que se trabaja si la hay. */
export interface Message {
  text: string
  pageId?: number
}

/** Un campo de una página que se está llenando y lo que hace falta para proponer su texto. */
export interface SuggestionRequest {
  mode: 'complete' | 'write' | 'improve'
  label: string
  language: 'es' | 'en' | 'pt'
  text?: string
  maxLength?: number
  pageId?: number
  context?: { label: string; text: string }[]
}

/** Una página entera para proponer su SEO: sus textos, las notas del equipo y la búsqueda que eligió. */
export interface SeoRequest {
  language: 'es' | 'en' | 'pt'
  panelLanguage?: 'es' | 'en' | 'pt'
  keyword?: string
  notes?: string
  faq?: boolean
  pageId?: number
  context: { label: string; text: string }[]
}

/** Quien usa el asistente y el permiso de minutos con el que este actúa en el CMS en su nombre. */
export interface Caller {
  userId: string
  role: string
  delegation: string
}

export type Action = 'list' | 'create' | 'read' | 'message' | 'suggest'

export const openapi = createRequire(import.meta.url)('@platform/contracts/assistant-v1.openapi.json')
const ajv = new Ajv2020({ allErrors: false, strict: true })
export const validateMessage = ajv.compile<Message>(openapi.components.schemas.Message)
export const validateSuggestion = ajv.compile<SuggestionRequest>(openapi.components.schemas.SuggestionRequest)
export const validateSeo = ajv.compile<SeoRequest>(openapi.components.schemas.SeoRequest)
