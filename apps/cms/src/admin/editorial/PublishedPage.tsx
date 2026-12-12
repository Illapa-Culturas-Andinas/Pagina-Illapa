'use client'

import React, { useEffect, useRef, useState } from 'react'

import { previewFrameTitle, publishedFrameTitle, publishedReason } from './publishedText'

/** HU-01 (RF-04) · La página publicada, renderizada por la web del sitio.
 *
 * El servidor entrega la URL completa (`publishedUrl`); aquí no se compone
 * ninguna. Un marco no permite saber si la web lo bloquea o está caída, así que
 * el enlace «Abrir en pestaña nueva» acompaña siempre al marco. */

export type PublishedView = { title: string; url: string }

/** Identificador del motivo común del sitio, al que apuntan los botones deshabilitados. */
export const publishedSiteReasonId = 'published-unavailable'

/** Lo que el marco permite a la web: scripts, su propio origen, formularios y
 * ventanas nuevas. Sin `allow-top-navigation`: un enlace `target="_top"` de la
 * página publicada no puede sacar al editor del CMS. Efectos que se aceptan:
 * - sin `allow-popups-to-escape-sandbox`, una pestaña abierta desde el marco
 *   hereda el mismo sandbox;
 * - sin `allow-modals` ni `allow-downloads`, alert/confirm/print y las descargas
 *   no hacen nada dentro del marco;
 * - `allow-scripts` + `allow-same-origin` solo aísla si la web y el CMS están en
 *   orígenes distintos (en el mismo origen la página podría quitarse el sandbox).
 * Por eso «Abrir en pestaña nueva», sin sandbox, acompaña siempre al marco. */
export const publishedFrameSandbox = 'allow-scripts allow-same-origin allow-forms allow-popups'

function PublishedFrame({ title, url }: PublishedView) {
  return <iframe className="published-frame" title={publishedFrameTitle(title)} src={url} sandbox={publishedFrameSandbox} referrerPolicy="no-referrer" loading="lazy" />
}

function NewTabLink({ url }: { url: string }) {
  return <a className="editorial-button" href={url} target="_blank" rel="noopener noreferrer">Abrir en pestaña nueva</a>
}

const frameHint = 'Si el recuadro queda en blanco o muestra un error, la web no responde o no admite mostrarse dentro del CMS: use «Abrir en pestaña nueva».'

/** «Ver» de una fila del listado. Sin URL sigue en el orden de tabulación y
 * anuncia su motivo (`aria-disabled` + `aria-describedby`), pero no abre nada. */
export function ViewPublishedButton({ id, title, url, pathname, unavailable, onView }: {
  id: string; title: string; url: string | null; pathname: string | null; unavailable: string | null | undefined
  onView: (view: PublishedView, trigger: HTMLButtonElement) => void
}) {
  const reason = publishedReason({ url, pathname, unavailable })
  const label = `Ver ${title} publicada`
  if (url) return <button type="button" className="editorial-button published-view" aria-label={label} aria-haspopup="dialog"
    onClick={event => onView({ title, url }, event.currentTarget)}>Ver</button>
  const reasonId = reason?.scope === 'site' ? publishedSiteReasonId : `published-reason-${id}`
  return <>
    <button type="button" className="editorial-button published-view" aria-label={label} aria-disabled="true" aria-describedby={reasonId}>Ver</button>
    {reason?.scope === 'page' && <small id={reasonId} className="published-view__reason">{reason.short}</small>}
  </>
}

/** Panel modal con la página publicada. El foco entra en «Cerrar», Esc lo
 * cierra y, al cerrarse, quien lo abre devuelve el foco al botón «Ver». */
export function PublishedPageDialog({ view, onClose }: { view: PublishedView | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!view || !element) return
    if (!element.open) element.showModal()
    close.current?.focus()
  }, [view])
  if (!view) return null
  return <dialog ref={dialog} className="published-dialog" data-testid="published-dialog" aria-labelledby="published-dialog-title" aria-describedby="published-dialog-hint" onClose={onClose}>
    <div className="published-dialog__header">
      <div>
        <h2 id="published-dialog-title">{publishedFrameTitle(view.title)}</h2>
        <p className="published-url"><code>{view.url}</code></p>
      </div>
      <div className="editorial-dialog-actions">
        <button ref={close} type="button" className="editorial-button" onClick={() => dialog.current?.close()}>Cerrar</button>
        <NewTabLink url={view.url} />
      </div>
    </div>
    <p id="published-dialog-hint" className="published-hint">Es la versión que ve el público ahora, servida por la web del sitio. {frameHint}</p>
    <PublishedFrame title={view.title} url={view.url} />
  </dialog>
}

/** Página junto al formulario del editor: columna lateral en pantallas anchas y
 * bloque debajo en estrechas, plegable en ambos casos.
 *
 * HU-04 (RF-12): además de la versión publicada puede mostrar el borrador
 * guardado. `previewHref` es el enlace del CMS que acuña un token por carga y
 * redirige a la web del sitio; el marco se vuelve a cargar cuando cambia la
 * versión guardada (`key`). Lo que aún no se guardó no aparece: se avisa. */
export type PanelMode = 'draft' | 'published'

export function PublishedPagePanel({ title, url, previewHref = null, version = null, dirty = false }: {
  title: string; url: string | null; previewHref?: string | null; version?: string | null; dirty?: boolean
}) {
  const [open, setOpen] = useState(true)
  const [chosen, setChosen] = useState<PanelMode>(url ? 'published' : 'draft')
  const mode: PanelMode = chosen === 'published' && url ? 'published' : previewHref ? 'draft' : 'published'
  const shown = mode === 'draft' ? previewHref : url
  if (!shown) return null
  const both = Boolean(url && previewHref)
  return <aside className="editorial-card published-panel" data-testid="published-panel" data-open={String(open)} data-mode={mode} aria-labelledby="published-panel-title">
    <div className="published-panel__header">
      <h2 id="published-panel-title">{mode === 'draft' ? 'Vista previa del borrador' : 'Página publicada'}</h2>
      <div className="editorial-actions">
        {both && <div className="published-mode" role="group" aria-label="Versión que se muestra">
          <button type="button" className="editorial-button" aria-pressed={mode === 'draft'} onClick={() => setChosen('draft')}>Borrador</button>
          <button type="button" className="editorial-button" aria-pressed={mode === 'published'} onClick={() => setChosen('published')}>Publicada</button>
        </div>}
        <button type="button" className="editorial-button" aria-expanded={open} aria-controls="published-panel-body" onClick={() => setOpen(value => !value)}>{open ? 'Ocultar' : 'Mostrar'}</button>
        <NewTabLink url={shown} />
      </div>
    </div>
    <div id="published-panel-body" hidden={!open}>
      {mode === 'draft' ? <>
        <p className="published-hint">Es la última versión guardada de este borrador{version ? ` (versión ${version})` : ''}, tal como la mostraría la web del sitio. Solo la ve quien tiene sesión en el CMS; el enlace caduca a los pocos minutos y no se publica nada. {frameHint}</p>
        {dirty && <p className="published-hint published-hint--warning" role="status" data-testid="preview-dirty">Hay cambios sin guardar que la vista previa todavía no muestra. Guarde el borrador para verlos.</p>}
        {open && <iframe key={version ?? 'draft'} className="published-frame" data-testid="preview-frame" title={previewFrameTitle(title)} src={shown} sandbox={publishedFrameSandbox} referrerPolicy="no-referrer" />}
      </> : <>
        <p className="published-hint">Es la versión que ve el público ahora; no incluye los cambios de este borrador hasta que se publiquen. {frameHint}</p>
        <p className="published-url"><code>{shown}</code></p>
        <PublishedFrame title={title} url={shown} />
      </>}
    </div>
  </aside>
}
