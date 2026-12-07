'use client'

import React, { forwardRef, useState } from 'react'

export type InsertableType = { slug: string; label: string; description?: string }
export type InsertionPosition = { value: string; label: string }

/**
 * The single insertion point of a composition: every editor that adds
 * components (free pages, local components of flexible templates and other
 * typed block lists) goes through this component and its one contract,
 * `onAdd(type, position)`. The shared component catalogue (later unit) replaces
 * its presentation here without touching the editors. Types are the ones the
 * caller already filtered by the profile and the template; the server
 * re-validates every revision.
 *
 * Without `positions`, one button per type adds it at the end. With
 * `positions` (flexible template), a type and an anchored position are chosen.
 */
export const ComponentInsertion = forwardRef<HTMLButtonElement, {
  id: string
  types: InsertableType[]
  readOnly: boolean
  onAdd: (type: string, position: string | null) => void
  positions?: InsertionPosition[]
  legend?: string
}>(function ComponentInsertion({ id, types, readOnly, onAdd, positions, legend }, firstButton) {
  const [type, setType] = useState(types[0]?.slug ?? '')
  const [position, setPosition] = useState(positions?.at(-1)?.value ?? 'end')
  const chosen = types.some(item => item.slug === type) ? type : types[0]?.slug ?? ''
  const chosenPosition = positions?.some(item => item.value === position) ? position : positions?.at(-1)?.value ?? 'end'
  if (positions) return <fieldset className="composition-add" data-testid="component-insertion">
    <legend>{legend ?? 'Añadir componente local'}</legend>
    <label htmlFor={`${id}-type`}>Tipo</label>
    <select id={`${id}-type`} disabled={readOnly} value={chosen} onChange={event => setType(event.target.value)}>
      {types.map(item => <option key={item.slug} value={item.slug}>{item.label}</option>)}
    </select>
    <label htmlFor={`${id}-position`}>Posición</label>
    <select id={`${id}-position`} disabled={readOnly} value={chosenPosition} onChange={event => setPosition(event.target.value)}>
      {positions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    <button ref={firstButton} type="button" disabled={readOnly || !chosen} onClick={() => onAdd(chosen, chosenPosition)}>{legend ?? 'Añadir componente local'}</button>
  </fieldset>
  return <div className="component-insertion" data-testid="component-insertion">
    <div className="block-actions">{types.map((item, at) => <button key={item.slug} ref={at === 0 ? firstButton : undefined} type="button" disabled={readOnly}
      aria-describedby={item.description ? `${id}.block-${item.slug}-desc` : undefined} onClick={() => onAdd(item.slug, null)}>Añadir {item.label}</button>)}</div>
    {types.some(item => item.description) && <div className="block-descriptions">{types.filter(item => item.description).map(item =>
      <p key={item.slug} id={`${id}.block-${item.slug}-desc`} className="field-description">{item.label}: {item.description}</p>)}</div>}
  </div>
})
