'use client'
import { useId, useState, type FormEvent } from 'react'
import { maxGroup, rateFor } from '../../../lib/group'
import { longDate, price, type Messages } from '../../../lib/messages'
import { groupText, today } from '../../../lib/quote'
import type { Market } from '../../../lib/site'
import { Counter } from '../../ui/counter'
import { Icon } from '../../ui/icon'

/**
 * Fecha y viajeros con el total al momento. No hay reservas en línea: el botón abre WhatsApp con
 * la solicitud escrita. Para una sola persona no hay precio publicado y se ofrece cotizar.
 */
export function Booking({
  tour,
  rows,
  currency,
  label,
  whatsapp,
  departure,
  market,
  text,
}: {
  tour: string
  rows: { label: string; price: number }[]
  currency: string
  /** Texto del botón de reserva, el que puso el editor. */
  label: string
  whatsapp: string
  /** Fecha de una salida fija: sustituye al calendario. */
  departure?: string
  market: Market
  text: Messages
}) {
  const id = useId()
  const [date, setDate] = useState('')
  const [adults, setAdults] = useState(2)
  const [children, setChildren] = useState(0)

  const travelers = adults + children
  const rate = rateFor(rows, travelers)
  const money = (value: number) => price(value, currency, market.locale)
  const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const lines = [
      rate ? text.bookHello : text.bookQuoteHello,
      tour,
      departure && `${text.departure}: ${departure}`,
      date && `${text.bookDate}: ${longDate(date, market.locale)}`,
      groupText({ adults, children }, text),
      rate && `${text.bookTotal}: ${money(rate * travelers)}`,
    ].filter(Boolean)
    window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener')
  }

  return (
    <form className="booking" onSubmit={submit}>
      {departure ? (
        <p className="booking__departure">
          <Icon name="calendar" />
          <span>{text.departure}</span>
          <strong>{departure}</strong>
        </p>
      ) : (
        <div className="field">
          <label htmlFor={`${id}-date`}>{text.bookDate}</label>
          <input
            id={`${id}-date`}
            type="date"
            required={rate !== undefined}
            value={date}
            // El mínimo se pone al entrar: el servidor no sabe qué día es para quien visita.
            onFocus={event => (event.currentTarget.min = today())}
            onChange={event => setDate(event.target.value)}
          />
        </div>
      )}
      <Counter
        label={text.bookAdultsLabel}
        hint={text.bookAdultsHint}
        value={adults}
        min={1}
        max={maxGroup - children}
        onChange={setAdults}
        text={text}
      />
      <Counter
        label={text.bookChildrenLabel}
        hint={text.bookChildrenHint}
        value={children}
        min={0}
        max={maxGroup - adults}
        onChange={setChildren}
        text={text}
      />
      <div className="booking__result" aria-live="polite">
        {rate !== undefined ? (
          <p className="booking__sum">
            <span>
              {money(rate)} × {count(travelers, text.tripTraveler, text.tripTravelers)}
            </span>
            <strong>{money(rate * travelers)}</strong>
          </p>
        ) : (
          <p className="booking__quote">
            <strong>{text.bookQuoteTitle}</strong>
            {text.bookQuoteText}
          </p>
        )}
        {travelers === maxGroup && <p className="booking__note">{text.bookMax}</p>}
      </div>
      <button type="submit" className="button button--green button--block">
        {rate === undefined && <Icon name="whatsapp" />}
        {rate === undefined ? text.bookQuote : label}
      </button>
    </form>
  )
}
