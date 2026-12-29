import { longDate, type Messages } from './messages/index.ts'
import type { Market } from './site.ts'

/** Lo que una persona cuenta de su viaje. Solo es obligatorio cuántos viajan. */
export type Quote = {
  /** Tour o campaña de la página; en las demás, su título. */
  subject: string
  /** La página es un tour o una campaña, no una guía ni un destino. */
  isTour: boolean
  tripType?: string
  /** Fecha elegida (AAAA-MM-DD). Sin ella ni salida fija, aún no la sabe. */
  date?: string
  /** Salida fija de una campaña, ya escrita. */
  departure?: string
  adults: number
  children: number
  phone?: string
}
export type QuoteLine = { label: string; value: string }

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`

/** Adultos y niños en palabras: «2 adultos, 1 niño». */
export const groupText = ({ adults, children }: Pick<Quote, 'adults' | 'children'>, text: Messages) =>
  [
    count(adults, text.bookAdult, text.bookAdults),
    ...(children > 0 ? [count(children, text.bookChild, text.bookChildren)] : []),
  ].join(', ')

/** La solicitud, dato por dato: es el resumen que ve la persona y el principio del mensaje a ventas. */
export function quoteLines(quote: Quote, text: Messages, locale: Market['locale']): QuoteLine[] {
  const date = quote.departure ?? (quote.date ? longDate(quote.date, locale) : text.quoteNoDate)
  return [
    { label: quote.isTour ? text.quoteTour : text.quotePage, value: quote.subject },
    ...(quote.tripType ? [{ label: text.quoteType, value: quote.tripType }] : []),
    { label: quote.departure ? text.departure : text.bookDate, value: date },
    { label: text.quoteTravelers, value: groupText(quote, text) },
    ...(quote.phone ? [{ label: 'WhatsApp', value: quote.phone }] : []),
  ]
}

/** Mensaje para ventas: los datos primero y, si escribió algo, sus palabras. */
export const quoteMessage = (lines: QuoteLine[], message = '') =>
  [...lines.map(({ label, value }) => `${label}: ${value}`), ...(message ? ['', message] : [])].join('\n')

/** El mismo formato que exige la API. */
export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

/** Un número al que se pueda escribir desde otro país: con prefijo y entre 8 y 15 cifras. */
export const validPhone = (value: string) =>
  /^(\+|00)[\d\s().-]+$/.test(value) && /^\d{8,15}$/.test(value.replace(/^00/, '').replace(/\D/g, ''))

/** Hoy en la hora de quien visita, como AAAA-MM-DD. */
export const today = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
