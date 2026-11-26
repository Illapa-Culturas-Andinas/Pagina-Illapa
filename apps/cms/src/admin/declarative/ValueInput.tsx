'use client'

import React from 'react'
import { booleanDraft, dateDraft, inputText, integerDraft, textDraft } from '../../declarative/form'
import { selectOptions, type Attribute } from '../../declarative/schema'

type Props = {
  attribute: Attribute
  id: string
  value: unknown
  disabled: boolean
  invalid?: boolean
  describedBy?: string
  onChange: (value: unknown) => void
  onBlur?: () => void
}

/** One control per declared type. Values are only ever rendered as text. */
export function ValueInput({ attribute, id, value, disabled, invalid, describedBy, onChange, onBlur }: Props) {
  const common = { id, disabled, onBlur, 'aria-invalid': invalid || undefined, 'aria-describedby': describedBy, 'aria-required': attribute.required || undefined }
  const text = inputText(value)
  switch (attribute.type) {
    case 'textarea':
      return <textarea {...common} rows={5} value={text} onChange={event => onChange(textDraft(event.target.value))} />
    case 'integer':
      // Not type="number": browsers report unparsable input as empty, which would drop it.
      return <input {...common} type="text" inputMode="numeric" autoComplete="off" value={text} onChange={event => onChange(integerDraft(event.target.value))} />
    case 'boolean':
    case 'select': {
      const options = attribute.type === 'boolean' ? [['true', 'Sí'], ['false', 'No']] : selectOptions(attribute.options ?? '').map(option => [option, option])
      const expected = attribute.type === 'boolean' ? 'boolean' : 'string'
      // The "empty" and "rejected" entries use indexes that no option text can collide with.
      const selected = value === undefined ? -1 : typeof value === expected ? options.findIndex(([raw]) => raw === String(value)) : -2
      const index = value !== undefined && selected < 0 ? -2 : selected
      return <select {...common} value={String(index)} onChange={event => {
        const at = Number(event.target.value)
        if (at === -1) onChange(undefined)
        else if (at >= 0) onChange(attribute.type === 'boolean' ? booleanDraft(options[at][0]) : options[at][0])
      }}>
        <option value="-1">Sin valor</option>
        {options.map(([raw, label], at) => <option key={raw} value={String(at)}>{label}</option>)}
        {index === -2 && <option value="-2">Valor no admitido: {text}</option>}
      </select>
    }
    case 'date': {
      // A date control reports a half typed date as empty and fires no change
      // event for it, so incompleteness is also checked on key release and blur.
      const settle = (input: HTMLInputElement) => { if (input.validity.badInput) onChange(dateDraft(input.value, true)) }
      return <input {...common} type="date" max="9999-12-31" value={text}
        onChange={event => onChange(dateDraft(event.target.value, event.target.validity.badInput))}
        onKeyUp={event => settle(event.currentTarget)}
        onBlur={event => { settle(event.currentTarget); onBlur?.() }} />
    }
    case 'text':
      return <input {...common} type="text" value={text} onChange={event => onChange(textDraft(event.target.value))} />
  }
}
