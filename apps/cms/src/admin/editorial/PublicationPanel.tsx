'use client'

import React from 'react'

import { stateSummary } from './request'

export type EditorialResource = { document_id: string; version_id: string; state: string; published_pathname?: string | null; published_url?: string | null; has_publication?: boolean; direct_allowed?: boolean }
export type EditorialAction = 'submit' | 'return' | 'approve' | 'reject' | 'publish' | 'publish-direct'

/** Review and publication of the working version: the actions shown follow the
 * site capabilities of the account and the state of the version; the editorial
 * command re-checks authority, policy and evidence before acting. */
export function PublicationPanel({ resource, dirty, loading, busy, can, siteActive, run, children }: {
  resource: EditorialResource | undefined
  dirty: boolean
  loading: boolean
  busy: boolean
  can: (action: EditorialAction) => boolean
  siteActive: boolean
  run: (action: EditorialAction) => void
  children?: React.ReactNode
}) {
  const summary = resource ? stateSummary(resource.state, Boolean(resource.has_publication)) : null
  const publication = resource?.published_pathname ? `Versión publicada vigente en ${resource.published_pathname}`
    : resource?.has_publication ? 'Versión publicada vigente' : 'Pendiente de primera publicación'
  return <section className="editorial-card editorial-publication" aria-labelledby="publication-title">
    <p className="editorial-eyebrow">FLUJO EDITORIAL</p><h2 id="publication-title">Revisión y publicación</h2>
    <p className="editorial-card-description">En el flujo supervisado, una persona distinta del autor revisa la versión antes de su publicación.</p>
    <div className="publication-state"><span className="publication-state__dot" /><div>
      <strong>{summary ? summary.working : 'Nuevo'}</strong>
      <p>Versión de trabajo {resource?.version_id ?? 'sin guardar'} · {publication}</p>
      {summary?.published && <p className="editorial-hint">La versión publicada sigue siendo la que entrega la API pública hasta que se publique la versión de trabajo.</p>}
    </div></div>
    {dirty && <p className="editorial-hint">Guarde los cambios para realizar una acción editorial.</p>}
    {!resource && <p className="editorial-hint">Guarde el borrador para iniciar el flujo de revisión.</p>}
    {resource && !dirty && !loading && <div className="editorial-actions" aria-label="Acciones editoriales">
      {can('submit') && ['draft', 'rejected'].includes(resource.state) && <button className="editorial-button editorial-button--primary" disabled={busy} onClick={() => run('submit')}>Enviar a revisión</button>}
      {can('return') && ['in-review', 'approved', 'rejected'].includes(resource.state) && <button className="editorial-button" disabled={busy} onClick={() => run('return')}>Devolver a borrador</button>}
      {can('approve') && resource.state === 'in-review' && <button className="editorial-button editorial-button--primary" disabled={busy} onClick={() => run('approve')}>Aprobar versión</button>}
      {can('reject') && resource.state === 'in-review' && <button className="editorial-button" disabled={busy} onClick={() => run('reject')}>Rechazar versión</button>}
      {can('publish') && siteActive && resource.state === 'approved' && <button className="editorial-button editorial-button--primary" disabled={busy} onClick={() => run('publish')}>Publicar versión aprobada</button>}
      {can('publish-direct') && siteActive && resource.direct_allowed && ['draft', 'rejected'].includes(resource.state) &&
        <button className="editorial-button" disabled={busy} onClick={() => run('publish-direct')}>Publicar directamente</button>}
    </div>}
    {children}
  </section>
}
