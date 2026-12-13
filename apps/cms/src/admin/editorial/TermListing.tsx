'use client'

import React, { useEffect, useMemo, useState } from 'react'

import { editorialHref, type EditorialLocation } from '../navigation/editorialUrl'
import { buildTree, routesOf, type TreeNode } from './categoryTree'
import { followLink, formatDate, request, stateSummary } from './request'
import type { TermListRow } from '../../editorial/listing'

type Loaded = { query: string; rows: TermListRow[]; truncated: boolean }

/** Listing of the Categorías module (TER-38): the categories of the active
 * site as an expandable hierarchy, or the tags as a table, with search and the
 * creation actions the account may use. Reads `mode=list` of the editorial
 * workspace; the server authorizes and scopes it to the active site. */
export function TermListing({ siteId, collection, location, canCreate, onLoaded }: {
  siteId: string
  collection: 'categories' | 'tags'
  location: EditorialLocation
  canCreate: boolean
  onLoaded: (sites: unknown, ready: boolean) => void
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const q = location.q
  const query = new URLSearchParams({ siteId, collection, mode: 'list', ...(q ? { q } : {}) }).toString()
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    onLoaded(null, false)
    request<{ sites: unknown; terms: { rows: TermListRow[]; truncated: boolean } }>('/api/editorial/workspace?' + query, undefined, controller.signal)
      .then(body => { if (!controller.signal.aborted) { setLoaded({ query, ...body.terms }); setError(''); onLoaded(body.sites, true) } },
        (reason: Error) => { if (!controller.signal.aborted) { setError(reason.message); onLoaded(null, true) } })
    return () => controller.abort()
  }, [query, attempt, onLoaded])
  const current = loaded?.query === query ? loaded : null
  const rows = useMemo(() => current?.rows ?? [], [current])
  const tree = useMemo(() => buildTree(rows), [rows])
  const routes = useMemo(() => routesOf(rows), [rows])
  const noun = collection === 'categories' ? 'categorías' : 'etiquetas'
  const toggle = (id: string) => setExpanded(previous => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next })
  const base = { modulo: 'categorias' as const, coleccion: collection === 'tags' ? 'tags' : null }
  const recordHref = (id: string) => editorialHref({ ...base, id, q })
  const createHref = (parent?: string) => editorialHref({ ...base, vista: 'nuevo', padre: parent ?? null, q })
  const search = (value: string | null) => window.history.pushState(null, '', editorialHref({ ...base, q: value }))

  const state = (row: TermListRow) => {
    const summary = stateSummary(row.state, row.published)
    return <span className="term-state">{summary.working}{summary.published ? ` · ${summary.published}` : row.published ? '' : ' · sin publicar'}</span>
  }
  const node = (item: TreeNode<TermListRow>): React.ReactNode => {
    const open = q !== null || expanded.has(item.id)
    const title = item.title ?? `#${item.id}`
    const route = routes.get(item.id)
    const groupId = `category-children-${item.id}`
    return <li key={item.id} data-testid="category-node" data-category-id={item.id} className="category-node">
      <div className="category-node__row">
        {item.children.length > 0
          ? <button type="button" className="category-node__toggle" aria-expanded={open} aria-controls={open ? groupId : undefined} disabled={q !== null}
            aria-label={`${open ? 'Contraer' : 'Expandir'} ${title}`} onClick={() => toggle(item.id)}>{open ? '▾' : '▸'}</button>
          : <span className="category-node__leaf" aria-hidden="true">·</span>}
        <a href={recordHref(item.id)} onClick={followLink} className="category-node__title">{title}</a>
        <code className="category-node__route">{route ?? 'ruta pendiente de slug'}</code>
        {state(item)}
        <span className="category-node__count">{item.children.length} {item.children.length === 1 ? 'subcategoría' : 'subcategorías'} · {item.pages} {item.pages === 1 ? 'página' : 'páginas'}</span>
        {canCreate && <a href={createHref(item.id)} onClick={followLink} aria-label={`Crear subcategoría de ${title}`} className="category-node__action">Crear subcategoría</a>}
      </div>
      {item.children.length > 0 && open && <ul id={groupId} role="group" aria-label={`Subcategorías de ${title}`}>{item.children.map(node)}</ul>}
    </li>
  }

  return <section className="editorial-card term-listing" data-testid="category-listing" aria-labelledby="term-listing-title">
    <div className="term-listing__header">
      <h2 id="term-listing-title">{collection === 'categories' ? 'Categorías del sitio' : 'Etiquetas del sitio'}</h2>
      {canCreate && <a className="editorial-button editorial-button--primary" href={createHref()} onClick={followLink}>{collection === 'categories' ? 'Crear categoría raíz' : 'Crear etiqueta'}</a>}
    </div>
    {collection === 'categories' && <p className="editorial-card-description">Una categoría raíz no tiene padre y su ruta empieza en la raíz del sitio. Una subcategoría cuelga de otra categoría
      y su ruta continúa la de su padre. La categoría principal de una página fija el inicio de la ruta de esa página.</p>}
    <form className="editorial-field term-listing__search" role="search" aria-label={`Buscar ${noun}`} onSubmit={event => {
      event.preventDefault()
      const value = new FormData(event.currentTarget).get('q')
      search(typeof value === 'string' ? value.trim() || null : null)
    }}>
      <label htmlFor="term-search">Buscar {noun}</label>
      <input key={q ?? ''} id="term-search" name="q" type="search" defaultValue={q ?? ''} maxLength={120} aria-describedby="term-search-hint" />
      <p id="term-search-hint" className="field-hint">{collection === 'categories' ? 'Busca por nombre o slug y conserva las categorías superiores de cada coincidencia.' : 'Busca por nombre o slug.'}</p>
      <div className="row-actions"><button type="submit" className="editorial-button">Buscar</button>
        {q && <button type="button" className="editorial-button" onClick={() => search(null)}>Limpiar búsqueda</button>}
      </div>
    </form>
    {error && <p className="editorial-message editorial-message--error" role="alert">{error} <button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p>}
    {!current && !error && <p className="editorial-muted" role="status">Cargando {noun}…</p>}
    {current?.truncated && <p className="editorial-hint" role="status">Se muestran las primeras {rows.length} {q ? 'coincidencias. Acote la búsqueda para ver menos resultados.' : `${noun}. Puede buscar en todas las de este sitio.`}</p>}
    {current && rows.length === 0 && <p className="editorial-hint" role="status">{q
      ? `Ninguna ${collection === 'categories' ? 'categoría' : 'etiqueta'} coincide con «${q}».`
      : `Este sitio todavía no tiene ${noun}.`}</p>}
    {current && rows.length > 0 && collection === 'categories' && <ul className="category-tree" aria-label="Árbol de categorías">{tree.map(node)}</ul>}
    {current && rows.length > 0 && collection === 'tags' && <div className="editorial-table-scroll"><table className="editorial-table" aria-label="Etiquetas del sitio">
      <thead><tr><th scope="col">Nombre</th><th scope="col">Slug</th><th scope="col">Estado</th><th scope="col">Modificada</th><th scope="col">Acciones</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <td><a href={recordHref(row.id)} onClick={followLink}>{row.title ?? `#${row.id}`}</a></td>
        <td><code>{row.slug ?? '—'}</code></td><td>{state(row)}</td><td>{formatDate(row.updatedAt)}</td>
        <td><a href={recordHref(row.id)} onClick={followLink} aria-label={`Abrir ${row.title ?? row.id}`}>Abrir</a></td>
      </tr>)}</tbody>
    </table></div>}
  </section>
}
