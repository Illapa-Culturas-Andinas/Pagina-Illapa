'use client'
import { useId, useState, type FormEvent } from 'react'
import { maxGroup } from '../../../lib/group'
import type { Messages } from '../../../lib/messages'
import { Icon } from '../../ui/icon'

const groupSizes = Array.from({ length: maxGroup }, (_, index) => index + 1)

/**
 * Buscador de la portada: destino, fecha y viajeros. No hay reservas en línea, así que
 * «Explorar» abre WhatsApp con la consulta ya escrita para que un asesor responda.
 */
export function TripSearch({ whatsapp, text }: { whatsapp: string; text: Messages }) {
  const id = useId()
  const [destination, setDestination] = useState('')
  const [date, setDate] = useState('')
  const [travelers, setTravelers] = useState(2)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const lines = [
      text.tripHello,
      destination && `${text.tripWhere} ${destination}`,
      date && `${text.tripWhen} ${date}`,
      `${text.tripWho} ${travelers} ${travelers === 1 ? text.tripTraveler : text.tripTravelers}`,
    ].filter(Boolean)
    window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener')
  }

  return (
    <form className="trip-search" onSubmit={submit}>
      <div className="trip-search__field">
        <Icon name="pin" />
        <label htmlFor={`${id}-where`}>{text.tripWhere}</label>
        <input
          id={`${id}-where`}
          value={destination}
          onChange={event => setDestination(event.target.value)}
          placeholder={text.tripWhereHint}
          autoComplete="off"
        />
      </div>
      <div className="trip-search__field">
        <Icon name="calendar" />
        <label htmlFor={`${id}-when`}>{text.tripWhen}</label>
        <input id={`${id}-when`} type="date" value={date} onChange={event => setDate(event.target.value)} />
      </div>
      <div className="trip-search__field">
        <Icon name="travelers" />
        <label htmlFor={`${id}-who`}>{text.tripWho}</label>
        <select id={`${id}-who`} value={travelers} onChange={event => setTravelers(Number(event.target.value))}>
          {groupSizes.map(size => (
            <option key={size} value={size}>
              {size} {size === 1 ? text.tripTraveler : text.tripTravelers}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="button trip-search__submit">
        {text.tripExplore}
        <Icon name="search" />
      </button>
    </form>
  )
}
