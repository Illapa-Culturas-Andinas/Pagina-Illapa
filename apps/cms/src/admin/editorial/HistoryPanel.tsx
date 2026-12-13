'use client'

import React, { useEffect, useRef, useState } from 'react'

import { decisionSummary, followLink, publishedVersions, type PublishedVersion } from './request'
import { editorialHref } from '../navigation/editorialUrl'
import type { TermListRow } from '../../editorial/listing'

type Row = Record<string, unknown>
const modelLabels: Record<string, string> = { pages: 'Página', categories: 'Categoría', tags: 'Etiqueta', 'site-settings': 'Ajustes del sitio' }

/** Recorded decisions, route events and inbound references of a record, and,
 * for a category, its subcategories and the pages that use it. Read-only:
 * every row comes from the server (editorial_events, route_events,
 * content_links and the listing of the site). */
/** HU-07 (RF-22) · Confirmación de la restauración. El foco entra en «Cancelar»
 * y Esc cierra sin restaurar. */
function RestoreDialog({ target, busy, onCancel, onConfirm }: { target: PublishedVersion | null; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!target || !element) return
    if (!element.open) element.showModal()
    cancel.current?.focus()
  }, [target])
  if (!target) return null
  return <dialog ref={dialog} data-testid="restore-dialog" aria-labelledby="restore-title" aria-describedby="restore-description" onClose={onCancel}>
    <h2 id="restore-title">Restaurar la versión {target.version} como borrador</h2>
    <p id="restore-description">Se creará un borrador nuevo con el contenido de esa publicación: título, resumen, contenido, componentes, SEO, medios y datos del perfil. La ruta, el slug, las categorías, la plantilla y el perfil de la página no cambian. La web no cambia hasta que el borrador se publique.</p>
    <div className="editorial-dialog-actions">
      <button ref={cancel} type="button" className="editorial-button" onClick={() => dialog.current?.close()}>Cancelar</button>
      <button type="button" className="editorial-button editorial-button--primary" disabled={busy} onClick={onConfirm}>Restaurar como borrador</button>
    </div>
  </dialog>
}

/** `restore` solo se pasa para páginas: lista sus publicaciones y permite
 * recuperar una como borrador. `blocked` explica por qué no se puede ahora. */
export type RestoreControl = { currentVersion: string | null; blocked: string | null; busy: boolean; onRestore: (version: string) => Promise<boolean> }

export function HistoryPanel({ history, routes, inbound, category, restore }: {
  restore?: RestoreControl
  history: Row[] | undefined
  routes: Row[] | undefined
  inbound: Row[] | undefined
  category?: { id: string; terms: TermListRow[] | null }
}) {
  const row = category?.terms?.find(item => item.id === category.id)
  const children = category?.terms?.filter(item => item.parent === category.id) ?? []
  const [target, setTarget] = useState<PublishedVersion | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const versions = restore ? publishedVersions(history, restore.currentVersion) : []
  const closeRestore = () => { setTarget(null); trigger.current?.focus() }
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
    {restore && <div data-testid="published-versions">
      <h3 id="published-versions-title">Versiones publicadas <span>({versions.length})</span></h3>
      {versions.length ? <>
        {restore.blocked && <p id="restore-blocked" className="field-hint" role="status">{restore.blocked}</p>}
        <ul className="published-versions" aria-labelledby="published-versions-title">{versions.map(item => <li key={item.version}>
          <span>{item.label}{item.current ? ' · vigente' : ''}</span>
          {!item.current && <button type="button" className="editorial-button" aria-label={`Restaurar como borrador la versión ${item.version}`}
            aria-disabled={restore.blocked || restore.busy ? 'true' : undefined} aria-describedby={restore.blocked ? 'restore-blocked' : undefined} aria-haspopup="dialog"
            onClick={event => { if (restore.blocked || restore.busy) return; trigger.current = event.currentTarget; setTarget(item) }}>Restaurar como borrador</button>}
        </li>)}</ul>
      </> : <p>Esta página todavía no tiene versiones publicadas.</p>}
      <RestoreDialog target={target} busy={restore.busy} onCancel={closeRestore}
        onConfirm={() => { const version = target?.version; if (version) void restore.onRestore(version).then(closeRestore) }} />
    </div>}
    <h3>Decisiones editoriales</h3>
    {history?.length ? <ul>{history.map((event, at) => <li key={at}>{decisionSummary(event)}</li>)}</ul>
      : <p>Sin decisiones registradas.</p>}
    {routes && routes.length > 0 && <><h3>Rutas publicadas</h3><ul>{routes.map((event, at) => <li key={at}>{String(event.occurred_at)}: {String(event.old_pathname ?? 'nueva')} → {String(event.pathname)}{event.content_hash ? ` · SHA-256 ${event.content_hash}` : ''} · {String(event.decision ?? '')} · {String(event.reason ?? '')} · {String(event.note ?? '')}</li>)}</ul></>}
  </section>
}
