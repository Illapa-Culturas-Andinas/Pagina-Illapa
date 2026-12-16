import type { SiteLocale } from '../../../../../packages/contracts/content.ts'
import { en, type Messages } from './en.ts'
import { es } from './es.ts'
import { pt } from './pt.ts'

/** Textos fijos de la interfaz, un archivo por idioma. El contenido editorial viene del CMS. */
const messages: Record<SiteLocale, Messages> = { en, es, pt }

export type { Messages }
export const messagesFor = (locale: SiteLocale): Messages => messages[locale] ?? en

export function price(value: number, currency: string, locale: SiteLocale): string {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)
  } catch {
    return `${currency} ${value}`
  }
}

export function longDate(value: string, locale: SiteLocale): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value))
}

/** «7 días», «1 día». */
export const dayCount = (days: number, text: Messages) => `${days} ${days === 1 ? text.day : text.days}`

/** «6 noches», «1 noche». */
export const nightCount = (nights: number, text: Messages) => `${nights} ${nights === 1 ? text.night : text.nights}`
