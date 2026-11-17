import { messages as en } from './locales/english/messages'
import { messages as es } from './locales/spanish/messages'
import { messages as pt } from './locales/portuguese/messages'

export const locales = ['en', 'es', 'pt'] as const
export type Locale = (typeof locales)[number]
export const translations = { en, es, pt }

export const localePaths: Record<Locale, string> = {
  en: '/',
  es: '/es/',
  pt: '/pt/',
}
