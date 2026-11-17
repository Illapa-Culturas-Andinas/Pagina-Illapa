import { messages as en } from './locales/en/messages'
import { messages as es } from './locales/es/messages'
import { messages as pt } from './locales/pt/messages'

export const locales = ['en', 'es', 'pt'] as const
export type Locale = (typeof locales)[number]
export const translations = { en, es, pt }

export const localePaths: Record<Locale, string> = {
  en: '/',
  es: '/es/',
  pt: '/pt/',
}
