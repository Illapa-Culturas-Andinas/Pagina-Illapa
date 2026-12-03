'use client'

import React, { useEffect, useState } from 'react'
import { isDraftDiagnostics, type DraftDiagnostics } from '../editorial/draftDiagnosticsContract'

const stateLabels: Record<string, string> = {
  draft: 'borrador', 'in-review': 'en revisión', approved: 'aprobado', published: 'publicado', rejected: 'rechazado',
}

type View = { request: string; status: 'loading' | 'ready' | 'forbidden' | 'stale' | 'error'; data?: DraftDiagnostics; message?: string }

/** Only the saved identity is sent. Local form content never enters this request. */
export function DraftDiagnosticsPanel({ siteId, id, version, editorialState, dirty }: {
  siteId: string
  id: string
  version: string
  editorialState: string
  dirty: boolean
}) {
  const [attempt, setAttempt] = useState(0)
  const requestKey = [siteId, id, version, editorialState, attempt].join('|')
  const [view, setView] = useState<View>({ request: requestKey, status: 'loading' })
  const current: View = view.request === requestKey ? view : { request: requestKey, status: 'loading' }
  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ siteId, id, version })
    fetch('/api/editorial/draft-diagnostics?' + params, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const body: unknown = await response.json().catch(() => null)
        if (response.status === 403) setView({ request: requestKey, status: 'forbidden' })
        else if (response.status === 409) setView({ request: requestKey, status: 'stale' })
        else if (!response.ok) setView({ request: requestKey, status: 'error' })
        else if (!isDraftDiagnostics(body)) setView({ request: requestKey, status: 'error' })
        else setView({ request: requestKey, status: 'ready', data: body })
      })
      .catch((error: Error) => { if (!controller.signal.aborted) setView({ request: requestKey, status: 'error', message: error.message }) })
    return () => controller.abort()
  }, [siteId, id, version, editorialState, attempt, requestKey])

  const data = current.data
  const loading = current.status === 'loading'
  return <section className="draft-diagnostics" aria-label="Diagnóstico editorial">
    <div className="draft-diagnostics__header">
      <div><h2>Diagnóstico editorial</h2><p>Comprueba campos, referencias y medios de la versión guardada antes de publicar. No representa la presentación pública.</p></div>
      {/* aria-disabled keeps keyboard focus while the request is in flight. */}
      <button type="button" aria-disabled={loading} onClick={() => { if (!loading) setAttempt(value => value + 1) }}>Actualizar diagnóstico</button>
    </div>
    <p>Estado editorial: <strong>{stateLabels[editorialState] ?? editorialState}</strong> · Colección {data?.collection ?? 'pages'} · Documento {data?.id ?? id} · Versión {data?.version ?? version}</p>
    {dirty && <p role="status" className="draft-diagnostics__notice">Hay cambios sin guardar. El diagnóstico corresponde exclusivamente al documento {id}, versión {version}.</p>}
    {current.status === 'loading' && <p role="status">Comprobando la versión guardada…</p>}
    {current.status === 'forbidden' && <p role="alert">Sin permiso para este diagnóstico. Compruebe la membresía vigente y que el sitio no esté archivado.</p>}
    {current.status === 'stale' && <p role="alert">La versión guardada cambió. Recargue la versión guardada para actualizar el diagnóstico.</p>}
    {current.status === 'error' && <p role="alert">No se pudo cargar el diagnóstico. Intente actualizarlo; sus cambios locales se conservan.</p>}
    {data && <div className="draft-diagnostics__results" data-testid="draft-diagnostics-results" aria-busy={loading}>
      {data.diagnostics.length ? <>
        <h3>{data.diagnostics.length} {data.diagnostics.length === 1 ? 'problema' : 'problemas'} que requieren atención</h3>
        <ul className="draft-diagnostics__list" aria-label="Problemas editoriales">
          {data.diagnostics.map((item, index) => <li key={`${item.path}-${item.code}-${index}`} data-diagnostic={item.code} data-severity={item.severity}>
            <code>{item.path}</code> · <strong>{item.code}</strong>: {item.message}
          </li>)}
        </ul>
      </> : <p role="status">No se detectaron problemas de campos, referencias o medios en esta versión. La aprobación y las reglas del sitio se comprueban al publicar.</p>}
    </div>}
  </section>
}
