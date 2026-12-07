'use client'

import React from 'react'

import { followLink } from './request'
import { editorialHref } from '../navigation/editorialUrl'
import type { TermListRow } from '../../editorial/listing'

type Row = Record<string, unknown>
const modelLabels: Record<string, string> = { pages: 'Página', categories: 'Categoría', tags: 'Etiqueta', 'site-settings': 'Ajustes del sitio' }

/** Recorded decisions, route events and inbound references of a record, and,
 * for a category, its subcategories and the pages that use it. Read-only:
 * every row comes from the server (editorial_events, route_events,
 * content_links and the listing of the site). */
export function HistoryPanel({ history, routes, inbound, category }: {
  history: Row[] | undefined
  routes: Row[] | undefined
  inbound: Row[] | undefined
  category?: { id: string; terms: TermListRow[] | null }
}) {
  const row = category?.terms?.find(item => item.id === category.id)
  const children = category?.terms?.filter(item => item.parent === category.id) ?? []
  return <section className="editorial-card editorial-activity" aria-labelledby="history-title">
    <h2 id="history-title">Historial y dependencias</h2>
    {category && <div data-testid="category-dependencies">
      <h3>Dependencias de la categoría</h3>
      {category.terms === null ? <p className="editorial-muted" role="status">Cargando dependencias…</p> : <>
        <p>{row?.pages ?? 0} {row?.pages === 1 ? 'página usa' : 'páginas usan'} esta categoría como categoría principal.</p>
        {children.length ? <ul aria-label="Subcategorías">{children.map(child => <li key={child.id}>
          <a href={editorialHref({ modulo: 'categorias', id: child.id })} onClick={followLink}>{child.title ?? `#${child.id}`}</a>
        </li>)}</ul> : <p>No tiene subcategorías.</p>}
        <p className="field-hint">El servidor bloquea cambios de slug o de padre que afectarían a una página publicada (TER-38).</p>
      </>}
    </div>}
    <h3>Referencias de otros contenidos <span>({inbound?.length ?? 0})</span></h3>
    {inbound?.length ? <ul>{inbound.map((link, at) => <li key={at}>{modelLabels[String(link.collection)] ?? String(link.collection)} #{String(link.document_id)} · {String(link.slot) === 'published' ? 'versión publicada' : 'borrador'} · campo {String(link.field_path)}</li>)}</ul>
      : <p>Ningún otro contenido enlaza este registro.</p>}
    <h3>Decisiones editoriales</h3>
    {history?.length ? <ul>{history.map((event, at) => <li key={at}>{String(event.occurred_at)}: {event.publication_mode === 'direct' ? 'Publicación directa' : event.publication_mode === 'reviewed' ? 'Publicación revisada' : String(event.action)} · usuario #{String(event.actor_id)} · versión {String(event.version_id)}{event.next_slug ? ` · Slug: ${event.previous_slug ?? '—'} → ${event.next_slug}` : ''}</li>)}</ul>
      : <p>Sin decisiones registradas.</p>}
    {routes && routes.length > 0 && <><h3>Rutas publicadas</h3><ul>{routes.map((event, at) => <li key={at}>{String(event.occurred_at)}: {String(event.old_pathname ?? 'nueva')} → {String(event.pathname)}{event.content_hash ? ` · SHA-256 ${event.content_hash}` : ''} · {String(event.decision ?? '')} · {String(event.reason ?? '')} · {String(event.note ?? '')}</li>)}</ul></>}
  </section>
}
