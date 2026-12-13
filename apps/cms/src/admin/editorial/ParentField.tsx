'use client'

import React, { useMemo } from 'react'

import { derivedRoute, parentChoices, type TermNode } from './categoryTree'

/** Parent of a category (or tag) in the main section of its form, with the
 * difference between a root and a subcategory and the route the category
 * takes. Choices exclude the term itself and its descendants; the server still
 * refuses cycles, other sites' parents and changes that would move published
 * routes (TER-38). */
export function ParentField({ terms, value, self, slug, title, onChange, readOnly, collection }: {
  terms: TermNode[] | null
  value: unknown
  self: string | null
  slug: unknown
  title: unknown
  onChange: (parent: number | null) => void
  readOnly: boolean
  collection: 'categories' | 'tags'
}) {
  const choices = useMemo(() => parentChoices(terms ?? [], self), [terms, self])
  const selected = value == null || value === '' ? '' : String(value)
  const label = collection === 'categories' ? 'Categoría padre' : 'Etiqueta superior'
  // The server derives a missing slug from the name; the preview does the same plainly.
  const segment = typeof slug === 'string' && slug.trim() ? slug.trim() : typeof title === 'string' && title.trim()
    ? title.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : ''
  const route = terms ? derivedRoute(terms, selected || null, segment || null) : null
  return <div className="editorial-field parent-field">
    <label htmlFor="parent">{label}</label>
    <select id="parent" value={selected} disabled={readOnly || terms === null} aria-describedby="parent-explanation"
      onChange={event => onChange(event.target.value ? Number(event.target.value) : null)}>
      <option value="">{collection === 'categories' ? 'Ninguna: es una categoría raíz' : 'Ninguna: etiqueta de primer nivel'}</option>
      {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
      {selected && !choices.some(choice => choice.id === selected) && <option value={selected}>{terms === null ? 'Cargando…' : `#${selected} (no disponible como padre)`}</option>}
    </select>
    <p id="parent-explanation" data-testid="parent-explanation" className="field-description">
      {collection === 'categories'
        ? 'Sin padre, es una categoría raíz y su ruta empieza en la raíz del sitio. Con padre, es una subcategoría y su ruta continúa la de su categoría padre. Solo se ofrecen categorías de este sitio que no crean ciclos.'
        : 'Sin etiqueta superior, la etiqueta es de primer nivel; con ella, agrupa etiquetas relacionadas. Las etiquetas no generan rutas canónicas.'}
    </p>
    {collection === 'categories' && <p className="editorial-hint" role="status" data-testid="category-route">
      Ruta derivada: <strong>{route ?? 'se calculará al guardar'}</strong>. Se forma con los slugs de sus categorías superiores y el suyo; no se edita manualmente.
    </p>}
  </div>
}
