'use client'

import React, { forwardRef, useState } from 'react'
import { filterThreshold, filterTypes, type InsertableType } from './filterTypes'

export type { InsertableType }
export type InsertionPosition = { value: string; label: string }

/**
 * The single insertion point of a composition: every editor that adds
 * components (free pages, local components of flexible templates and other
 * typed block lists) uses `onAdd(type, position)`. Callers supply types allowed
 * by their editorial context. The server revalidates each revision.
 */
export const ComponentInsertion = forwardRef<HTMLButtonElement, {
  id: string
  types: InsertableType[]
  readOnly: boolean
  onAdd: (type: string, position: string | null) => void
  positions?: InsertionPosition[]
  legend?: string
  action?: { label: string; typeLabel: string }
}>(function ComponentInsertion({ id, types, readOnly, onAdd, positions, legend, action }, firstButton) {
  const [type, setType] = useState(types[0]?.slug ?? '')
  const [query, setQuery] = useState('')
  const filterable = types.length >= filterThreshold
  const shown = filterable ? filterTypes(types, query) : types
  const [position, setPosition] = useState(positions?.at(-1)?.value ?? 'end')
  const chosen = shown.some(item => item.slug === type) ? type : shown[0]?.slug ?? ''
  const chosenPosition = positions?.some(item => item.value === position) ? position : positions?.at(-1)?.value ?? 'end'
  // Enter in the filter must not submit the enclosing editor form.
  const filter = filterable && <div className="component-filter">
    <label htmlFor={`${id}-filter`}>Buscar componente</label>
    <input id={`${id}-filter`} type="search" autoComplete="off" disabled={readOnly} value={query} aria-describedby={`${id}-filter-count`}
      onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} />
    <span id={`${id}-filter-count`} role="status" className="field-hint">{query.trim() ? (shown.length ? `${shown.length} de ${types.length} componentes coinciden.` : 'Ningún componente coincide con la búsqueda.') : ''}</span>
  </div>
  if (positions || action) return <fieldset className="composition-add" data-testid="component-insertion">
    <legend>{legend ?? 'Añadir componente local'}</legend>
    {filter}
    <label htmlFor={`${id}-type`}>{action?.typeLabel ?? 'Tipo'}</label>
    <select id={`${id}-type`} disabled={readOnly} value={chosen} onChange={event => setType(event.target.value)}>
      {shown.map(item => <option key={item.slug} value={item.slug}>{item.label}</option>)}
    </select>
    {positions && <>
      <label htmlFor={`${id}-position`}>Posición</label>
      <select id={`${id}-position`} disabled={readOnly} value={chosenPosition} onChange={event => setPosition(event.target.value)}>
        {positions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </>}
    <button ref={firstButton} type="button" disabled={readOnly || !chosen || positions?.length === 0}
      onClick={() => onAdd(chosen, positions ? chosenPosition : null)}>{action?.label ?? legend ?? 'Añadir componente local'}</button>
  </fieldset>
  return <div className="component-insertion" data-testid="component-insertion">
    {filter}
    <div className="block-actions">{shown.map((item, at) => <button key={item.slug} ref={at === 0 ? firstButton : undefined} type="button" disabled={readOnly}
      aria-describedby={item.description ? `${id}.block-${item.slug}-desc` : undefined} onClick={() => onAdd(item.slug, null)}>Añadir {item.label}</button>)}</div>
    {shown.some(item => item.description) && <div className="block-descriptions">{shown.filter(item => item.description).map(item =>
      <p key={item.slug} id={`${id}.block-${item.slug}-desc`} className="field-description">{item.label}: {item.description}</p>)}</div>}
  </div>
})
