import { useId } from 'react'
import type { Messages } from '../../lib/messages'
import { Icon } from './icon'
import './counter.css'

/** Cantidad con botones de quitar y agregar. */
export function Counter({
  label,
  hint,
  value,
  min,
  max,
  onChange,
  text,
}: {
  label: string
  hint: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  text: Messages
}) {
  const id = useId()
  return (
    <div className="counter" role="group" aria-labelledby={id}>
      <p id={id}>
        {label}
        <small>{hint}</small>
      </p>
      <button
        type="button"
        aria-label={`${text.bookRemove}: ${label}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Icon name="minus" />
      </button>
      <output aria-live="polite">{value}</output>
      <button
        type="button"
        aria-label={`${text.bookAdd}: ${label}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Icon name="plus" />
      </button>
    </div>
  )
}
