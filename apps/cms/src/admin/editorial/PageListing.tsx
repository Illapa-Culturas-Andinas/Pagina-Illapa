'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { editorialHref, type EditorialLocation } from '../navigation/editorialUrl'
import { parentChoices } from './categoryTree'
import { followLink, formatDate, request, stateSummary } from './request'
import { PublishedPageDialog, ViewPublishedButton, publishedSiteReasonId, type PublishedView } from './PublishedPage'
import { publishedSiteReason } from './publishedText'
import type { PageListRow } from '../../editorial/listing'

type ListBody = { sites: unknown; list: { rows: PageListRow[]; total: number; page: number; pageSize: number; totalPages: number; publishedUnavailable?: string | null }; categories: { id: string; title: string | null; slug: string | null; parent: string | null }[] }

/** Listing of the Páginas module (TER-37/43): the pages of the active site with
 * title, route, primary category, linked template or free mode, working state
 * (and the published version still in force), modification date and the
 * actions the account may use. Search, filters and page live in the URL, so
 * Borradores, En revisión and Publicadas are this same listing with a filter;
 * the server filters and paginates (`mode=list`).
 *
 * HU-01 (RF-04): «Ver» abre en un panel la versión publicada de la fila, servida
 * por la web del sitio (`publishedUrl` llega del servidor). Sin URL el botón
 * queda deshabilitado y remite a su motivo. */
export function PageListing({ siteId, location, canCreate, canEdit, onLoaded }: {
  siteId: string
  location: EditorialLocation
  canCreate: boolean
  canEdit: boolean
  onLoaded: (sites: unknown, ready: boolean) => void
}) {
  const { estado, q, categoria, modalidad, pagina } = location
  const query = useMemo(() => new URLSearchParams({ siteId, collection: 'pages', mode: 'list', pagina: String(pagina),
    ...(estado ? { estado } : {}), ...(q ? { q } : {}), ...(categoria ? { categoria } : {}), ...(modalidad ? { modalidad } : {}) }).toString(),
  [siteId, estado, q, categoria, modalidad, pagina])
  const [loaded, setLoaded] = useState<{ query: string; body: ListBody } | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    onLoaded(null, false)
    request<ListBody>('/api/editorial/workspace?' + query, undefined, controller.signal)
      .then(body => { setLoaded({ query, body }); setError(''); onLoaded(body.sites, true) },
        (reason: Error) => { if (!controller.signal.aborted) { setError(reason.message); onLoaded(null, true) } })
    return () => controller.abort()
  }, [query, attempt, onLoaded])
  const current = loaded?.query === query ? loaded.body : null
  const categories = useMemo(() => parentChoices(current?.categories ?? [], null), [current])
  const go = (next: Partial<EditorialLocation>) => window.history.pushState(null, '', editorialHref({ ...location, id: null, vista: null, pagina: 1, ...next }))
  const hrefOf = (id: string) => editorialHref({ ...location, id, vista: null })
  const list = current?.list
  const filtered = Boolean(estado || q || categoria || modalidad)
  // Página publicada abierta en el panel y el botón «Ver» que recupera el foco al cerrarlo.
  const [viewing, setViewing] = useState<PublishedView | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const view = useCallback((next: PublishedView, button: HTMLButtonElement) => { trigger.current = button; setViewing(next) }, [])
  const closeView = useCallback(() => { setViewing(null); trigger.current?.focus() }, [])
  const siteReason = publishedSiteReason(list?.publishedUnavailable)

  return <section className="editorial-card page-listing" data-testid="page-listing" aria-labelledby="page-listing-title">
    <div className="term-listing__header">
      <h2 id="page-listing-title">{estado === 'draft' ? 'Borradores' : estado === 'in-review' ? 'Páginas en revisión' : estado === 'published' ? 'Páginas publicadas' : 'Todas las páginas'}</h2>
      {canCreate && <a className="editorial-button editorial-button--primary" href={editorialHref({ ...location, id: null, vista: 'nuevo' })} onClick={followLink}>Crear página</a>}
    </div>
    <form className="page-listing__filters" role="search" aria-label="Buscar y filtrar páginas" onSubmit={event => {
      event.preventDefault()
      const search = new FormData(event.currentTarget).get('q')
      go({ q: typeof search === 'string' ? search.trim() || null : null })
    }}>
      <div className="editorial-field">
        <label htmlFor="pages-search">Buscar páginas</label>
        <input key={q ?? ''} id="pages-search" name="q" type="search" maxLength={120} defaultValue={q ?? ''} aria-describedby="pages-search-hint" />
        <p id="pages-search-hint" className="field-hint">Por título, slug o ruta.</p>
      </div>
      <button type="submit" className="editorial-button">Buscar</button>
      <div className="editorial-field">
        <label htmlFor="pages-filter-estado">Estado</label>
        <select id="pages-filter-estado" value={estado ?? ''} onChange={event => go({ estado: (event.target.value || null) as EditorialLocation['estado'] })}>
          <option value="">Todos los estados</option><option value="draft">Borradores</option><option value="in-review">En revisión</option><option value="published">Publicadas</option>
        </select>
      </div>
      <div className="editorial-field">
        <label htmlFor="pages-filter-categoria">Categoría principal</label>
        <select id="pages-filter-categoria" value={categoria ?? ''} onChange={event => go({ categoria: event.target.value || null })}>
          <option value="">Todas las categorías</option>
          {categories.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          {categoria && !categories.some(option => option.id === categoria) && <option value={categoria}>Categoría #{categoria}</option>}
        </select>
      </div>
      <div className="editorial-field">
        <label htmlFor="pages-filter-modalidad">Modalidad</label>
        <select id="pages-filter-modalidad" value={modalidad ?? ''} onChange={event => go({ modalidad: (event.target.value || null) as EditorialLocation['modalidad'] })}>
          <option value="">Libres y con plantilla</option><option value="libre">Libre (sin plantilla)</option><option value="plantilla">Con plantilla global</option>
        </select>
      </div>
      {filtered && <button type="button" className="editorial-button" onClick={() => go({ estado: null, q: null, categoria: null, modalidad: null })}>Limpiar filtros</button>}
    </form>
    {error && <p className="editorial-message editorial-message--error" role="alert">{error} <button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p>}
    {!current && !error && <p className="editorial-muted" role="status">Cargando páginas…</p>}
    {list && list.total === 0 && <p className="editorial-hint" role="status">{filtered ? 'Ninguna página coincide con la búsqueda o los filtros.' : 'Este sitio todavía no tiene páginas.'}{canCreate && !filtered ? ' Cree la primera con «Crear página».' : ''}</p>}
    {list && list.total > 0 && list.rows.length === 0 && <p className="editorial-hint" role="status">Esta página del listado ya no está disponible. <button type="button" onClick={() => go({ pagina: list.totalPages })}>Ir a la última página</button></p>}
    {list && siteReason && list.rows.length > 0 && <p id={publishedSiteReasonId} className="editorial-hint" data-testid="published-unavailable">«Ver» no está disponible: {siteReason}</p>}
    {list && <>
      <div className="editorial-table-scroll"><table className="editorial-table" aria-label="Páginas del sitio">
        <thead><tr>{['Título', 'Ruta', 'Categoría principal', 'Plantilla', 'Estado', 'Modificada', 'Acciones'].map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
        <tbody>{list.rows.map(row => {
          const state = stateSummary(row.state, row.publishedPathname !== null)
          const title = row.title || `Página #${row.id}`
          return <tr key={row.id} data-page-id={row.id}>
            <td><a href={hrefOf(row.id)} onClick={followLink}>{title}</a></td>
            <td><code>{row.pathname ?? 'se genera al guardar'}</code>{row.publishedPathname && row.publishedPathname !== row.pathname && <small> (publicada en <code>{row.publishedPathname}</code>)</small>}</td>
            <td>{row.category ? row.category.title ?? `#${row.category.id}` : 'Sin categoría'}</td>
            <td>{row.template ? row.template.title ?? `Plantilla #${row.template.id}` : 'Libre'}</td>
            <td><span className="status-pill">{state.working}</span>{state.published && <small className="page-listing__published"> {state.published}</small>}</td>
            <td>{formatDate(row.updatedAt)}</td>
            <td><div className="page-listing__actions">
              <a href={hrefOf(row.id)} onClick={followLink} aria-label={`${canEdit ? 'Editar' : 'Consultar'} ${title}`}>{canEdit ? 'Editar' : 'Consultar'}</a>
              <ViewPublishedButton id={row.id} title={title} url={row.publishedUrl} pathname={row.publishedPathname} unavailable={list.publishedUnavailable} onView={view} />
            </div></td>
          </tr>
        })}</tbody>
      </table></div>
      {list.rows.length > 0 && <nav className="editorial-pagination" aria-label="Paginación de páginas">
        <button type="button" disabled={list.page <= 1} onClick={() => go({ pagina: list.page - 1 })}>Anterior</button>
        <span>Página {list.page} de {list.totalPages} · {list.total} {list.total === 1 ? 'página' : 'páginas'}</span>
        <button type="button" disabled={list.page >= list.totalPages} onClick={() => go({ pagina: list.page + 1 })}>Siguiente</button>
      </nav>}
    </>}
    <PublishedPageDialog view={viewing} onClose={closeView} />
  </section>
}
