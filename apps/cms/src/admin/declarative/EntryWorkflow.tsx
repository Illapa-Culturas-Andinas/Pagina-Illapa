'use client'

import { useDocumentInfo, useFormFields, useFormModified } from '@payloadcms/ui'
import type { UIFieldClientComponent } from 'payload'
import React, { useState } from 'react'
import type { EditorialState, WorkflowAction } from '../../declarative/lifecycle'
import { useResource } from './client'
import './declarative.css'

type Exposure = { definition: number; enabled: boolean; publicFields: string[] }
type Status = {
  id: number; revision: number; state: EditorialState; archived: boolean; roles: string[]; self: number; authoredByYou: boolean
  site: { status: string; allowlisted: boolean }; publication: { revision: number; occurredAt: string } | null
  exposure: Exposure; publishedExposure: Exposure | null; visible: boolean; actions: WorkflowAction[]
  history: { action: string; actor: number; revision: string; occurredAt: string; policyRevision: number | null; requiredReviewers: number | null }[]
}

const stateLabels: Record<EditorialState, string> = { draft: 'Borrador', 'in-review': 'En revisión', approved: 'Aprobado', rejected: 'Rechazado', published: 'Publicado' }
const actionLabels: Record<string, string> = {
  create: 'Creación', edit: 'Edición', submit: 'Enviar a revisión', approve: 'Aprobar', reject: 'Rechazar',
  return: 'Devolver a borrador', publish: 'Publicar', withdraw: 'Retirar de la lectura pública', archive: 'Archivar',
}
// Actions that remove public content or freeze the record ask for a second click.
const confirmed: readonly WorkflowAction[] = ['withdraw', 'archive']
const messages: [RegExp, string][] = [
  [/Author cannot review/, 'Quien escribió alguna revisión de este registro no puede revisarlo.'],
  [/Stale revision/, 'El registro cambió mientras tanto. Recargue la página antes de continuar.'],
  [/Site lifecycle/, 'El estado del sitio no lo permite: un sitio en borrador no publica y uno archivado no admite cambios.'],
  [/Archived records/, 'El registro está archivado y no admite cambios.'],
  [/Recurso editorial no disponible|Current authority/, 'Su cuenta no tiene ahora el rol necesario en este sitio.'],
  [/quorum|already voted|Review authority changed/, 'La política de revisión del sitio no se cumple todavía (quórum o revisores vigentes).'],
  [/Independent publisher/, 'La política exige que publique otra persona, distinta de autor y revisores.'],
  [/does not allow publication/, 'La política de este envío es solo de revisión: no permite publicar.'],
  [/No public publication/, 'No hay una publicación vigente que retirar.'],
  [/workflow state|Current approval|Workflow state/i, 'El estado actual no admite esa acción.'],
]
function explain(message: string) { return messages.find(([pattern]) => pattern.test(message))?.[1] ?? message }

/** Workflow of a saved record. Grants nothing: every command is re-authorized
 * by the server under its lock, and the record revision is sent as a precondition.
 */
export const EntryWorkflow: UIFieldClientComponent = () => {
  const { id } = useDocumentInfo()
  const modified = useFormModified()
  const [attempt, setAttempt] = useState(0)
  // Saving the form advances the revision: read the workflow of the saved one.
  const saved = useFormFields(([fields]) => String(fields.revision?.initialValue ?? ''))
  const resource = useResource<Status>(id ? `/api/declarative-entries/workflow?id=${encodeURIComponent(String(id))}` : null, `${attempt}:${saved}`)
  const status = resource.data
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<WorkflowAction>()
  if (!id) return <div className="declarative declarative__notice" id="declarative-workflow"><p className="declarative__hint">Guarde el registro para iniciar su flujo editorial. Mientras tanto es privado.</p></div>

  async function run(action: WorkflowAction) {
    if (!status) return
    if (confirmed.includes(action) && pending !== action) { setPending(action); return }
    setPending(undefined); setBusy(true); setError(undefined); setNotice(undefined)
    try {
      const response = await fetch('/api/declarative-entries/workflow', {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, id: status.id, expectedRevision: status.revision }),
      })
      const body = await response.json().catch(() => ({})) as { errors?: { message?: string }[] }
      if (!response.ok) setError(explain(body.errors?.[0]?.message ?? `Error ${response.status}`))
      else setNotice(`Acción registrada: ${actionLabels[action]}.`)
    } catch { setError('No se pudo contactar con el servidor; el resultado es incierto. Recargue la página.') }
    finally { setBusy(false); setAttempt(previous => previous + 1) }
  }

  const exposure = status?.publishedExposure ?? status?.exposure
  return <div className="declarative declarative__notice" id="declarative-workflow" aria-busy={busy || !status}>
    <h3>Flujo editorial</h3>
    {status && <dl className="declarative__summary">
      <dt>Estado</dt><dd id="declarative-workflow-state">{status.archived ? 'Archivado' : stateLabels[status.state]} · revisión {status.revision}</dd>
      <dt>Lectura pública</dt>
      <dd id="declarative-workflow-public">{status.visible ? `Visible: revisión ${status.publication?.revision} publicada`
        : status.publication ? `Revisión ${status.publication.revision} publicada, pero no visible${!exposure?.enabled ? ': la versión del tipo no está expuesta' : !status.site.allowlisted ? ': el sitio no está habilitado para lectura pública' : status.site.status !== 'active' ? ': el sitio no está activo' : ''}`
          : 'No publicado: privado'}</dd>
      <dt>Campos públicos de la versión</dt>
      <dd>{exposure?.publicFields.length ? exposure.publicFields.join(', ') : 'Ninguno'}{exposure && !exposure.enabled ? ' (exposición no habilitada)' : ''}</dd>
      <dt>Sus roles</dt><dd>{status.roles.join(', ')}{status.authoredByYou ? ' · usted escribió una revisión de este registro' : ''}</dd>
    </dl>}
    {modified && <p role="status" className="declarative__hint">Hay cambios sin guardar. Las acciones del flujo se aplican a la revisión guardada; guarde primero si quiere revisar lo que escribió.</p>}
    {status && <div role="group" aria-label="Acciones del flujo editorial">
      {status.actions.length ? status.actions.map(action => <button key={action} type="button" disabled={busy || modified}
        onClick={() => void run(action)}>{pending === action ? `Confirmar: ${actionLabels[action]}` : actionLabels[action]}</button>)
        : <p className="declarative__hint">No hay acciones disponibles para su cuenta en este estado.</p>}
      {pending && <button type="button" onClick={() => setPending(undefined)}>Cancelar</button>}
    </div>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="declarative__error">{error}</p>}
    {resource.error && <p role="alert" className="declarative__error">{resource.error}</p>}
    {status && status.history.length > 0 && <details>
      <summary>Historial ({status.history.length})</summary>
      <ol>{status.history.map((event, index) => <li key={index}>
        {new Date(event.occurredAt).toISOString().slice(0, 19).replace('T', ' ')} UTC · {actionLabels[event.action] ?? event.action} · revisión {event.revision} ·
        {event.actor === status.self ? ' usted' : ` usuario #${event.actor}`}{event.requiredReviewers ? ` · política v${event.policyRevision}: ${event.requiredReviewers} revisor(es)` : ''}
      </li>)}</ol>
    </details>}
  </div>
}
