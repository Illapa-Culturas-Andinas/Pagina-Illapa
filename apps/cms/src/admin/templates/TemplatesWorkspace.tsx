'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { slotTypeLabel, templateLimits, templateSlotTypes } from '../../editorial/composition/model'
import { ComponentInsertion } from '../composition/ComponentInsertion'
import { useRecordTitle } from '../navigation/NavigationProvider'
import { UnsavedChangesDialog } from '../navigation/UnsavedChangesDialog'
import { useUnsavedChangesGuard } from '../navigation/useUnsavedChangesGuard'

/** TER-46/47 · Global templates workspace. Structure editing is a list of
 * typed components with accessible up/down/retire buttons (no canvas, no drag
 * and drop). Every action goes to POST /api/templates/command; the server
 * decides authority, review independence, impact and publication. */

type Slot = { slotId?: string; type: string; label: string; schemaVersion?: number; source?: { page: string; instance: string }; clientKey?: string }
type Structure = { mode: 'fixed' | 'flexible'; slots: Slot[] }
type PageRef = { pageId: string; siteId: string; title: string; revision: 'draft' | 'published' }
type Impact = { hash: string; fromVersion: number | null; fromMode: string | null; toMode: string; pages: PageRef[]; sites: { siteId: string; name: string; pages: number }[]
  added: { slotId: string; label: string; type: string }[]; removed: { slotId: string; label: string; type: string; pages: PageRef[] }[]; reordered: boolean
  adopted: { page: PageRef; slotId: string }[]; anchorConflicts: { page: PageRef; hidden: boolean }[]; fixedLocals: { page: PageRef; hidden: boolean }[]
  incompatible: { page: PageRef; slotId: string; expected: string; found: string }[]
  unavailableMedia: { page: PageRef; instance: string; slotId: string | null; media: string[] }[]
  policyConflicts: { page: PageRef; message: string }[] }
type Selected = { id: number; revision: number; state: string; author: number; origin: string; title: string; description: string | null; structure: Structure
  impact: Impact | null; impactError: string | null; pending: { slotId: string; preparedBy: number }[]
  events: { id: number; revision: number; actor: string; actor_id: number; action: string; mode: string | null; occurred_at: string }[]
  publications: { version: number; revision: number; mode: string; title: string; publisher: number; approver: number | null; publishedAt: string; structure: Structure }[]
  promotions: { slot_id: string; source_page: string; source_site: string; source_instance: string; revision: number }[]
  restorable: Slot[] }
type ListItem = { id: number; title: string; mode: string; revision: number; state: string; published_version: number | null; pages: number }
/** What the server lets this person do (R2-4): reading needs any template
 * capability; editing, reviewing and publishing are separate. The server
 * decides every command again; this only hides what would be refused. */
type Can = { manage: boolean; review: boolean; publish: boolean; direct: boolean }
type Workspace = { actor: number; can: Can; templates: ListItem[]; more: boolean; selected?: Selected }
type PageItem = { id: number; title: string; template_id: number | null }
type Sources = { sites: { site_id: string; name: string; status: string }[]; pages?: PageItem[]; more?: boolean; selectedPage?: PageItem
  page?: { id: string; title: string; template: number | null; components: { index: number; instanceId: string | null; type: string; label: string; slot: string | null; hidden: boolean; summary: string }[] } }
type CommandResult = { id: string; revision: number; state: string; version?: number; idempotent?: boolean; resumed?: boolean }

const stateLabels: Record<string, string> = { draft: 'Borrador', 'in-review': 'En revisión', approved: 'Aprobada', rejected: 'Rechazada', published: 'Publicada' }
const actionLabels: Record<string, string> = { create: 'Creación', edit: 'Edición', restore: 'Restauración', derive: 'Derivación desde página', promote: 'Incorporación de componente local',
  submit: 'Envío a revisión', approve: 'Aprobación', reject: 'Rechazo', return: 'Devolución a borrador', publish: 'Publicación' }
const modeLabel = (mode: string) => mode === 'fixed' ? 'Fija' : 'Flexible'
const slotChoices = templateSlotTypes.map(slug => ({ slug, label: slotTypeLabel(slug) }))

async function request<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal, ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.errors?.[0]?.message ?? 'No se pudo completar la operación.')
  return data as T
}

/** Client keys for slots not saved yet, so reordering keeps state and focus. */
let clientKeys = 0
const slotKey = (slot: Slot) => slot.slotId ?? slot.clientKey ?? ''
function focusMoved(key: string, direction: number) {
  requestAnimationFrame(() => {
    const find = (value: number) => document.querySelector<HTMLButtonElement>(`[data-move-slot="${key}"][data-direction="${value}"]`)
    const button = find(direction)
    ;(button && !button.disabled ? button : find(-direction))?.focus()
  })
}

type Form = { title: string; description: string; structure: Structure }
/** The form as the server saved it (an empty one while nothing is selected). */
const savedForm = (next: Workspace): Form => next.selected
  ? { title: next.selected.title, description: next.selected.description ?? '', structure: next.selected.structure }
  : { title: '', description: '', structure: { mode: 'flexible', slots: [] } }
/** Form value without client-only keys, to compare with the loaded revision. */
const comparable = (value: Form | null) => JSON.stringify(value && { ...value, structure: { ...value.structure,
  slots: value.structure.slots.map(({ clientKey: _key, ...slot }) => { void _key; return slot }) } })

/** Searchable, paginated list of templates (workspace list endpoint). */
function useTemplateList(reloadKey: number, review = false) {
  const [search, setSearch] = useState('')
  const [list, setList] = useState<{ items: ListItem[]; more: boolean } | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const url = useCallback((offset: number) => `/api/templates/workspace?q=${encodeURIComponent(search)}&offset=${offset}${review ? '&vista=revision' : ''}`, [search, review])
  useEffect(() => {
    let live = true
    const timer = setTimeout(() => request<Workspace>(url(0)).then(next => { if (live) { setList({ items: next.templates, more: next.more }); setError('') } },
      (reason: Error) => { if (live) setError(reason.message) }), 250)
    return () => { live = false; clearTimeout(timer) }
  }, [url, attempt, reloadKey])
  const more = () => list && request<Workspace>(url(list.items.length)).then(next => setList({ items: [...list.items, ...next.templates.filter(item => !list.items.some(old => old.id === item.id))], more: next.more }),
    (reason: Error) => setError(reason.message))
  return { search, setSearch, list, error, retry: () => setAttempt(value => value + 1), more }
}

export function TemplatesWorkspace() {
  const params = useSearchParams()
  const vista = params.get('vista')
  const review = vista === 'revision'
  const deriving = vista === 'desde-pagina' || params.has('derivar')
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  // TER-43: the open template is part of the URL (?id=N): reload, direct links
  // and back/forward reopen it. `vista` is kept for the module's submodules.
  const idParam = params.get('id')
  const selectedId = idParam && /^\d{1,18}$/.test(idParam) ? Number(idParam) : null
  const [form, setForm] = useState<Form | null>(null)
  const formRef = useRef<Form | null>(null)
  useEffect(() => { formRef.current = form })
  const [baseline, setBaseline] = useState('')
  const [reviewed, setReviewed] = useState(false)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [denied, setDenied] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const templates = useTemplateList(reloadKey, review)
  const ready = workspace !== null && (workspace.selected?.id ?? null) === selectedId
  const dirty = ready && form !== null && comparable(form) !== baseline
  const [leaving, setLeaving] = useState<null | (() => void)>(null)
  const operation = useRef(false)
  // Derivation and promotion forms keep their own state; the guard must see it too.
  const cards = useRef(new Map<string, string>())
  const markCard = useCallback((id: string, token: string | null) => { if (token) cards.current.set(id, token); else cards.current.delete(id) }, [])
  const guard = useUnsavedChangesGuard({ isDirty: () => dirty || cards.current.size > 0, isBusy: () => busy || operation.current, token: () => comparable(formRef.current) + [...cards.current].join('|'), onBlocked: proceed => setLeaving(() => proceed) })
  const address = (id: number | null, nextView: string | null) => {
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('id', String(id)); else url.searchParams.delete('id')
    if (nextView) url.searchParams.set('vista', nextView); else url.searchParams.delete('vista')
    for (const key of ['derivar', 'promover', 'sitio', 'pagina', 'instancia']) url.searchParams.delete(key)
    return url
  }

  const activeLoad = useRef<AbortController | null>(null)
  const load = useCallback((id: number | null) => {
    activeLoad.current?.abort()
    const controller = new AbortController()
    activeLoad.current = controller
    return request<Workspace>('/api/templates/workspace' + (id ? `?id=${id}` : ''), undefined, controller.signal).then(next => {
      if (controller.signal.aborted) return
      setWorkspace(next); setDenied(false); setReviewed(false)
      const value = savedForm(next)
      setForm(value); setBaseline(comparable(value)); setError('')
    }, (reason: Error) => {
      if (controller.signal.aborted) return
      setDenied(/autoridad global/i.test(reason.message)); setError(reason.message)
    })
  }, [])
  useEffect(() => {
    void load(selectedId)
    return () => activeLoad.current?.abort()
  }, [selectedId, load])
  // A change of view (listing, creation, derivation, review) starts from the saved
  // state: what the person discarded to get here must not reappear. No request is
  // made, so nothing typed afterwards can be overwritten by a late response.
  const latestWorkspace = useRef(workspace)
  useEffect(() => { latestWorkspace.current = workspace })
  const firstView = useRef(true)
  useEffect(() => {
    if (firstView.current) { firstView.current = false; return }
    const current = latestWorkspace.current
    if (!current) return
    const value = savedForm(current)
    setForm(value); setBaseline(comparable(value))
  }, [vista])

  const selected = ready ? workspace?.selected : undefined
  useRecordTitle(selected?.title)
  const select = (id: number | null, nextView = id ? (review ? 'revision' : null) : 'nuevo') => guard.request(() => {
    setNotice('')
    if (id !== selectedId || nextView !== vista || deriving) window.history.pushState(null, '', address(id, nextView))
    else void load(id)
  })
  const run = async (body: Record<string, unknown>, done: string) => {
    if (busy || operation.current) return
    operation.current = true; setBusy(true); setError(''); setNotice('')
    try {
      const result = await request<CommandResult>('/api/templates/command', body)
      const id = Number(result.id)
      const outcome = result.idempotent ? ' Ya estaba preparada con la misma identidad; sin cambios.'
        : result.resumed ? ' El componente vuelve con su misma identidad en un borrador nuevo; revise el impacto antes de publicar.' : ''
      setNotice(`${done}${outcome} Estado: ${stateLabels[result.state] ?? result.state}. Revisión ${result.revision}${result.version ? `, versión publicada ${result.version}` : ''}.`)
      setReloadKey(value => value + 1)
      // Leaving this view would discard the other card's pending input: keep the person here and say so.
      const others = [...cards.current.keys()].filter(key => key !== String(body.action))
      if (others.length && id !== selectedId) setNotice(previous => `${previous} La otra tarjeta conserva sus datos; abra la plantilla #${id} desde el listado cuando termine.`)
      else if (id !== selectedId) window.history.replaceState(null, '', address(id, review ? 'revision' : null))
      else await load(id)
      return result
    } catch (reason) { setError((reason as Error).message + ' Los cambios del formulario se conservan.') } finally { operation.current = false; setBusy(false) }
  }
  const save = () => form && run(selected
    ? { action: 'edit', id: selected.id, expectedRevision: selected.revision, content: { title: form.title, description: form.description || null, mode: form.structure.mode, slots: form.structure.slots.map(slot => slot.slotId ? { slotId: slot.slotId, label: slot.label } : { type: slot.type, label: slot.label }) } }
    : { action: 'create', content: { title: form.title, description: form.description || null, mode: form.structure.mode, slots: form.structure.slots.map(slot => ({ type: slot.type, label: slot.label })) } }, 'Borrador de plantilla guardado.')
  const transition = (action: string, done: string, extra: Record<string, unknown> = {}) => selected && run({ action, id: selected.id, expectedRevision: selected.revision, ...extra }, done)
  const setSlots = (slots: Slot[]) => form && setForm({ ...form, structure: { ...form.structure, slots } })
  const move = (index: number, direction: -1 | 1) => {
    if (!form) return
    const slots = [...form.structure.slots], target = index + direction
    if (target < 0 || target >= slots.length) return
    ;[slots[index], slots[target]] = [slots[target], slots[index]]
    setSlots(slots); setNotice(`«${slots[target].label}» movido a la posición ${target + 1} de ${slots.length}.`)
    focusMoved(slotKey(slots[target]), direction)
  }
  const typeLabel = slotTypeLabel

  if (denied) return <main className="editorial-workspace"><header className="editorial-header"><div><p className="editorial-eyebrow">CONTENIDO / PLANTILLAS</p><h1>Plantillas globales</h1></div></header>
    <p className="editorial-message editorial-message--error" role="alert">Sin autoridad global sobre plantillas. Las plantillas publicadas se eligen desde cada página.</p></main>

  const state = selected?.state
  const pending = selected?.pending ?? []
  const can: Can = workspace?.can ?? { manage: false, review: false, publish: false, direct: false }
  const readOnly = !can.manage
  const canSeeView = workspace !== null && (!deriving && vista !== 'nuevo' || can.manage) && (!review || can.review || can.publish)
  const showList = canSeeView && !deriving && vista !== 'nuevo'
  // `/admin/plantillas` es sólo el listado: el formulario vacío exige la vista explícita `nuevo`.
  const showStructure = canSeeView && !deriving && Boolean(selected || vista === 'nuevo' && can.manage)
  const canPublish = selected && selected.impact && reviewed && !dirty && !busy && state !== 'published' && selected.impact.incompatible.length === 0 && selected.impact.unavailableMedia.length === 0 && selected.impact.policyConflicts.length === 0
  return <main className="editorial-workspace templates-workspace">
    <header className="editorial-header">
      <div><p className="editorial-eyebrow">CONTENIDO / PLANTILLAS</p><h1>Plantillas globales</h1>
        <p>Estructuras compartidas por todos los sitios. Las páginas vinculadas aplican la última versión publicada al leerse; cada página conserva sus propios datos.</p></div>
      <div className="editorial-header-actions">
        {can.manage && <button type="button" className="editorial-button" disabled={busy} onClick={() => select(null)}>Nueva plantilla</button>}
        {can.manage && <button type="button" className="editorial-button" disabled={busy} onClick={() => select(null, 'desde-pagina')}>Crear desde página</button>}
        {can.manage && showStructure && <button type="button" className="editorial-button editorial-button--primary" disabled={busy || !ready || !form?.title.trim() || !dirty && !!selected} onClick={() => void save()}>Guardar borrador de plantilla</button>}
      </div>
    </header>
    {error && <p className="editorial-message editorial-message--error" role="alert">{error}{!busy && <> <button type="button" onClick={() => void load(selectedId)}>Volver a cargar la plantilla</button></>}</p>}
    {notice && <p className="editorial-message" role="status">{notice}</p>}
    {!ready && !error && <p role="status">Cargando plantillas…</p>}
    {ready && !canSeeView && <p role="alert">No tiene acceso a esta vista de plantillas.</p>}
    {showList && <section className="editorial-card" aria-labelledby="template-list-title">
      <h2 id="template-list-title">{review ? 'Plantillas pendientes de decisión' : 'Todas las plantillas'}</h2>
      <label htmlFor="template-search">Buscar plantilla</label>
      <input id="template-search" type="search" value={templates.search} onChange={event => templates.setSearch(event.target.value)} />
      <label htmlFor="template-select">Plantilla</label>
      <select id="template-select" disabled={busy} value={selectedId ?? ''} onChange={event => select(event.target.value ? Number(event.target.value) : null, review ? 'revision' : null)}>
        <option value="">Seleccionar plantilla</option>
        {templates.list?.items.map(item => <option key={item.id} value={item.id}>{item.title} · {stateLabels[item.state] ?? item.state}{item.published_version ? ` · v${item.published_version}` : ''}</option>)}
        {selected && !templates.list?.items.some(item => item.id === selected.id) && <option value={selected.id}>{selected.title} · {stateLabels[selected.state] ?? selected.state}</option>}
      </select>
      {templates.error && <p className="field-warning" role="alert">{templates.error} <button type="button" onClick={templates.retry}>Reintentar la lista de plantillas</button></p>}
      {templates.list && (templates.list.items.length ? <table>
        <thead><tr><th scope="col">Plantilla</th><th scope="col">Estado de trabajo</th><th scope="col">Publicación vigente</th><th scope="col">Páginas vinculadas</th></tr></thead>
        <tbody>{templates.list.items.map(item => <tr key={item.id}>
          <th scope="row"><button type="button" disabled={busy} onClick={() => select(item.id)}>{item.title}</button></th>
          <td>{stateLabels[item.state] ?? item.state} · revisión {item.revision}</td>
          <td>{item.published_version ? `Versión ${item.published_version}` : 'Sin publicar'}</td><td>{item.pages}</td>
        </tr>)}</tbody>
      </table> : <p>No se encontraron plantillas.</p>)}
      {templates.list?.more && <button type="button" onClick={() => void templates.more()}>Mostrar más plantillas</button>}
    </section>}
    {showStructure && selected && <div className="editorial-status" aria-label="Estado de la plantilla">
      <span className="status-pill">Estado: {stateLabels[selected.state] ?? selected.state}</span>
      <span className="status-pill">Revisión: {selected.revision}</span>
      <span className="status-pill">Versión publicada: {selected.publications.at(-1)?.version ?? 'ninguna'}</span>
      {dirty && <span className="status-pill status-pill--dirty">Cambios sin guardar</span>}
    </div>}
    <div className="editorial-layout">
      <div className="editorial-main">
        {deriving && can.manage && <DeriveCard key={`${params.get('sitio')}:${params.get('pagina')}`} busy={busy} run={run} onDirty={markCard}
          initialSite={params.get('sitio')} initialPage={params.get('pagina')} />}
        {showStructure && readOnly && <p className="editorial-hint" data-testid="template-read-only">Consulta de revisión y publicación: puede leer la estructura, el impacto y el historial; la edición requiere la gestión de plantillas.</p>}
        {ready && form && showStructure && <section className="editorial-card" aria-labelledby="template-structure-title">
          <h2 id="template-structure-title">{selected ? 'Estructura del borrador' : 'Nueva plantilla'}</h2>
          <fieldset className="template-structure-fields" disabled={readOnly || busy}>
          <div className="editorial-field"><label htmlFor="template-title">Título *</label>
            <input id="template-title" value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} /></div>
          <div className="editorial-field"><label htmlFor="template-description">Descripción</label>
            <textarea id="template-description" rows={3} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></div>
          <div className="editorial-field"><label htmlFor="template-mode">Modalidad</label>
            <select id="template-mode" value={form.structure.mode} onChange={event => setForm({ ...form, structure: { ...form.structure, mode: event.target.value as Structure['mode'] } })}>
              <option value="flexible">Flexible: las páginas pueden añadir componentes locales</option>
              <option value="fixed">Fija: las páginas no modifican la estructura</option>
            </select></div>
          <fieldset aria-describedby="template-slots-help"><legend>Componentes de la plantilla</legend>
            <p id="template-slots-help" className="field-description">Cada componente tiene una identidad estable: reordenar o renombrar no afecta a los datos de las páginas. El tipo no cambia; para otro tipo retire el componente y añada uno nuevo.</p>
            {form.structure.slots.length === 0 && <p>La plantilla no tiene componentes.</p>}
            <ol className="template-slots">{form.structure.slots.map((slot, index) => <li key={slotKey(slot)} data-slot-id={slot.slotId ?? ''}>
              <fieldset><legend>{index + 1} · {typeLabel(slot.type)}{slot.slotId ? '' : ' (nuevo)'}{slot.source ? ' · incorporado desde una página' : ''}{pending.some(item => item.slotId === slot.slotId) ? ' · incorporación pendiente de aprobación' : ''}</legend>
                <label htmlFor={`template-slot-${index + 1}-label`}>Nombre del componente {index + 1}</label>
                <input id={`template-slot-${index + 1}-label`} value={slot.label} onChange={event => setSlots(form.structure.slots.map((item, at) => at === index ? { ...item, label: event.target.value } : item))} />
                {slot.slotId && <p className="field-hint">Identificador estable: <code>{slot.slotId}</code></p>}
                <div className="row-actions" role="group" aria-label={`Orden y retirada del componente ${index + 1}`}>
                  <button type="button" data-move-slot={slotKey(slot)} data-direction="-1" disabled={busy || index === 0} onClick={() => move(index, -1)}>Subir componente {index + 1}</button>
                  <button type="button" data-move-slot={slotKey(slot)} data-direction="1" disabled={busy || index === form.structure.slots.length - 1} onClick={() => move(index, 1)}>Bajar componente {index + 1}</button>
                  <button type="button" disabled={busy} onClick={() => { setSlots(form.structure.slots.filter((_, at) => at !== index)); setNotice(`«${slot.label}» retirado del borrador. Los datos de las páginas se conservan.`) }}>Retirar componente {index + 1}</button>
                </div>
              </fieldset>
            </li>)}</ol>
            <ComponentInsertion id="template-add" types={slotChoices} readOnly={busy || readOnly || form.structure.slots.length >= templateLimits.slots}
              legend="Componentes disponibles" action={{ label: 'Añadir componente a la plantilla', typeLabel: 'Tipo de componente' }}
              onAdd={type => {
                const label = typeLabel(type)
                setSlots([...form.structure.slots, { type, label, clientKey: `nuevo-${++clientKeys}` }])
                setNotice(`${label} añadido al final del borrador.`)
              }} />
            {selected && selected.restorable.length > 0 && <div className="template-restorable"><p>Componentes retirados que pueden restaurarse con su identidad y sus datos:</p>
              <ul>{selected.restorable.filter(slot => !form.structure.slots.some(item => item.slotId === slot.slotId)).map(slot => <li key={slot.slotId}>
                {slot.label} ({typeLabel(slot.type)}){slot.source ? ' · incorporado desde una página' : ''} <button type="button" disabled={busy} onClick={() => setSlots([...form.structure.slots, slot])}>Restaurar «{slot.label}»</button></li>)}</ul></div>}
          </fieldset>
          </fieldset>
        </section>}
        {showStructure && selected && <section className="editorial-card editorial-publication" aria-labelledby="template-flow-title">
          <p className="editorial-eyebrow">FLUJO DE LA PLANTILLA</p><h2 id="template-flow-title">Revisión y publicación</h2>
          <p className="editorial-card-description">Una persona distinta de la autora aprueba cada revisión. La publicación directa queda registrada como tal. Los borradores nunca afectan a las páginas públicas.</p>
          {dirty && <p className="editorial-hint">Guarde el borrador antes de una acción del flujo.</p>}
          <div className="editorial-actions" aria-label="Acciones de la plantilla">
            {can.manage && ['draft', 'rejected'].includes(state ?? '') && <button className="editorial-button" disabled={busy || dirty} onClick={() => void transition('submit', 'Enviada a revisión.')}>Enviar plantilla a revisión</button>}
            {can.review && state === 'in-review' && <><button className="editorial-button editorial-button--primary" disabled={busy || dirty} onClick={() => void transition('approve', 'Revisión aprobada.')}>Aprobar revisión de plantilla</button>
              <button className="editorial-button" disabled={busy || dirty} onClick={() => void transition('reject', 'Revisión rechazada.')}>Rechazar revisión de plantilla</button></>}
            {can.review && ['in-review', 'approved', 'rejected'].includes(state ?? '') && <button className="editorial-button" disabled={busy || dirty} onClick={() => void transition('return', 'Devuelta a borrador.')}>Devolver plantilla a borrador</button>}
          </div>
          {selected.impact ? <ImpactPanel impact={selected.impact} typeLabel={typeLabel} />
            : <p className="field-warning" role="alert">No se pudo evaluar el impacto: {selected.impactError ?? 'error desconocido'}. La publicación queda bloqueada; el resto del editor y el historial siguen disponibles.{' '}
              <button type="button" disabled={busy} onClick={() => void load(selected.id)}>Volver a evaluar el impacto</button></p>}
          {can.publish && state !== 'published' && selected.impact && <>
            <label className="impact-confirmation" htmlFor="impact-reviewed"><input id="impact-reviewed" type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} /> He revisado el impacto en páginas y sitios</label>
            {pending.length > 0 && <p className="editorial-hint" data-testid="pending-promotions">Esta revisión incorpora {pending.length === 1 ? 'un componente promovido' : `${pending.length} componentes promovidos`} desde páginas: requiere revisión y aprobación independiente (de alguien que no preparó la incorporación); no admite publicación directa.</p>}
            <div className="editorial-actions">
              {state === 'approved' && <button className="editorial-button editorial-button--primary" disabled={!canPublish} onClick={() => void transition('publish', 'Plantilla publicada.', { impactHash: selected.impact!.hash })}>Publicar revisión aprobada</button>}
              {can.direct && pending.length === 0 && <button className="editorial-button" disabled={!canPublish} onClick={() => { if (window.confirm('La publicación directa omite la revisión independiente y queda registrada como directa. ¿Continuar?')) void transition('publish', 'Plantilla publicada directamente.', { impactHash: selected.impact!.hash, direct: true }) }}>Publicar directamente (administración global)</button>}
            </div>
          </>}
        </section>}
        {showStructure && selected && <section className="editorial-card" aria-labelledby="template-history-title">
          <h2 id="template-history-title">Historial</h2>
          <h3>Versiones publicadas</h3>
          {selected.publications.length ? <ol className="template-publications">{[...selected.publications].reverse().map(item => <li key={item.version}>
            Versión {item.version} (revisión {item.revision}) · {item.mode === 'direct' ? 'publicación directa' : `aprobada por usuario #${item.approver}`} · publicada por usuario #{item.publisher} · {item.publishedAt} · {item.structure.slots.length} componentes, {modeLabel(item.structure.mode).toLowerCase()}
            {can.manage && <>{' '}<button type="button" disabled={busy || dirty} onClick={() => void transition('restore', `Estructura de la versión ${item.version} restaurada en un borrador nuevo.`, { version: item.version })}>Restaurar estructura de la versión {item.version}</button></>}
          </li>)}</ol> : <p>Sin publicaciones.</p>}
          <h3>Decisiones</h3>
          <ul>{selected.events.map(item => <li key={item.id}>{item.occurred_at}: {actionLabels[item.action] ?? item.action}{item.mode ? ` (${item.mode === 'direct' ? 'directa' : 'aprobada'})` : ''} · revisión {item.revision} · {item.actor}</li>)}</ul>
          {selected.promotions.length > 0 && <><h3>Incorporaciones desde páginas</h3>
            <ul>{selected.promotions.map(item => <li key={item.slot_id}>Componente <code>{item.slot_id}</code> desde la página #{item.source_page} ({item.source_site}), revisión {item.revision}{pending.some(pend => pend.slotId === item.slot_id) ? ' · pendiente de publicación aprobada' : ''}</li>)}</ul></>}
        </section>}
      </div>
      {can.manage && (deriving || params.get('promover')) && <aside className="editorial-aside">
        <PromoteCard busy={busy} run={run} onDirty={markCard} initial={params.get('promover') ? { site: params.get('sitio'), page: params.get('pagina'), instance: params.get('instancia') } : null} />
      </aside>}
    </div>
    <UnsavedChangesDialog open={leaving !== null} busy={busy} onStay={() => setLeaving(null)}
      onDiscard={() => { const next = leaving; setLeaving(null); next?.() }} />
  </main>
}

function ImpactPanel({ impact, typeLabel }: { impact: Impact; typeLabel: (type: string) => string }) {
  const pageText = (page: PageRef) => `${page.siteId} · ${page.title} (${page.revision === 'published' ? 'publicada' : 'borrador'})`
  return <section className="template-impact" aria-labelledby="template-impact-title" data-testid="template-impact">
    <h3 id="template-impact-title">Impacto de la publicación</h3>
    <p>{impact.pages.length === 0 ? 'Ninguna página está vinculada.' : `${new Set(impact.pages.map(page => page.pageId)).size} páginas vinculadas en ${impact.sites.length} sitios (${impact.sites.map(site => `${site.name}: ${site.pages}`).join(', ')}).`}
      {' '}Versión publicada actual: {impact.fromVersion ?? 'ninguna'}.{impact.fromMode && impact.fromMode !== impact.toMode ? ` Cambia de ${modeLabel(impact.fromMode).toLowerCase()} a ${modeLabel(impact.toMode).toLowerCase()}.` : ''}{impact.reordered ? ' Cambia el orden de los componentes.' : ''}</p>
    {impact.added.length > 0 && <p>Componentes nuevos (llegan ocultos y sin contenido a las páginas existentes): {impact.added.map(slot => `${slot.label} (${typeLabel(slot.type)})`).join(', ')}.</p>}
    {impact.removed.map(slot => <p key={slot.slotId}>Se retira «{slot.label}»: deja de mostrarse en {slot.pages.length} revisiones de página que conservan sus datos{slot.pages.length ? `: ${slot.pages.map(pageText).join('; ')}` : ''}.</p>)}
    {impact.adopted.length > 0 && <p>Componentes locales que pasan a ocupar su componente promovido (sin duplicarse): {impact.adopted.map(item => pageText(item.page)).join('; ')}.</p>}
    {impact.anchorConflicts.length > 0 && <p role="note">Componentes locales cuyo componente de referencia desaparece (conflicto que la página deberá resolver; no se publican mientras tanto): {impact.anchorConflicts.map(item => pageText(item.page)).join('; ')}.</p>}
    {impact.fixedLocals.length > 0 && <p role="note">Componentes locales que una plantilla fija no publica: {impact.fixedLocals.map(item => pageText(item.page)).join('; ')}.</p>}
    {impact.incompatible.length > 0 && <p className="field-warning" role="alert">Publicación bloqueada: componentes visibles que dejarían de mostrarse: {impact.incompatible.map(item => `${pageText(item.page)}: ${item.found} → ${item.expected}`).join('; ')}.</p>}
    {impact.policyConflicts.length > 0 && <p className="field-warning" role="alert">Publicación bloqueada: {impact.policyConflicts.map(item => `${pageText(item.page)}: ${item.message}`).join('; ')}.</p>}
    {impact.unavailableMedia.length > 0 && <div className="field-warning" role="alert" data-testid="impact-unavailable-media"><p>Publicación bloqueada: estos componentes volverían a mostrarse con medios retirados o no publicados y la página dejaría de estar disponible. Corrija cada página (otro medio o el componente oculto), publíquela y vuelva a evaluar el impacto:</p>
      <ul>{impact.unavailableMedia.map(item => <li key={`${item.page.pageId}-${item.instance}`}>Sitio {item.page.siteId} · página «{item.page.title}» (#{item.page.pageId}, publicada) · medios {item.media.map(value => `#${value}`).join(', ')}</li>)}</ul></div>}
    {impact.pages.length > 0 && <details><summary>Páginas vinculadas</summary><ul>{impact.pages.map(page => <li key={`${page.pageId}-${page.revision}`}>{pageText(page)}</li>)}</ul></details>}
  </section>
}

/** Sites, searched pages of a site (paginated) and the selected page by ID. */
function useSources(siteId: string, pageId: string, free = false) {
  const [search, setSearch] = useState('')
  const [sources, setSources] = useState<Sources | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const query = useCallback((offset: number) => '/api/templates/sources?' + new URLSearchParams({ ...(siteId ? { siteId, q: search, offset: String(offset), ...(free ? { free: '1' } : {}) } : {}),
    ...(siteId && pageId ? { pageId } : {}) }), [siteId, pageId, search, free])
  useEffect(() => {
    let live = true
    const timer = setTimeout(() => request<Sources>(query(0)).then(next => { if (live) { setSources(next); setError('') } },
      (reason: Error) => { if (live) setError(reason.message) }), 250)
    return () => { live = false; clearTimeout(timer) }
  }, [query, attempt])
  const more = () => sources?.pages && request<Sources>(query(sources.pages.length)).then(next => setSources({ ...next, pages: [...sources.pages!, ...(next.pages ?? []).filter(item => !sources.pages!.some(old => old.id === item.id))] }),
    (reason: Error) => setError(reason.message))
  const pages = useMemo(() => {
    const list = sources?.pages ?? []
    return sources?.selectedPage && !list.some(item => item.id === sources.selectedPage!.id) ? [sources.selectedPage, ...list] : list
  }, [sources])
  return { sources, pages, error, retry: () => setAttempt(value => value + 1), search, setSearch, more }
}

function SourcesError({ error, retry, what }: { error: string; retry: () => void; what: string }) {
  return error ? <p className="field-warning" role="alert">{error} <button type="button" onClick={retry}>Reintentar la carga de {what}</button></p> : null
}

function DeriveCard({ busy, run, onDirty, initialSite, initialPage }: { busy: boolean; onDirty: (id: string, token: string | null) => void; run: (body: Record<string, unknown>, done: string) => Promise<unknown>; initialSite: string | null; initialPage: string | null }) {
  const [siteId, setSiteId] = useState(initialSite ?? ''), [pageId, setPageId] = useState(initialPage ?? '')
  const [title, setTitle] = useState(''), [mode, setMode] = useState('flexible')
  const deriveDirty = Boolean(title.trim() || mode !== 'flexible' || siteId !== (initialSite ?? '') || pageId !== (initialPage ?? ''))
  useEffect(() => { onDirty('derive', deriveDirty ? `derive:${siteId}:${pageId}:${title}:${mode}` : null); return () => onDirty('derive', null) }, [deriveDirty, title, siteId, pageId, mode, onDirty])
  const { sources, pages, error, retry, search, setSearch, more } = useSources(siteId, pageId, true)
  const free = sources?.page && sources.page.template == null
  return <section className="editorial-card" aria-labelledby="derive-title">
    <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    <h2 id="derive-title">Crear plantilla desde una página libre</h2>
    <p className="field-description">Reutiliza la estructura (tipos y orden), nunca los datos de la página. La plantilla nace en borrador y sigue el flujo de aprobación.</p>
    <label htmlFor="derive-site">Sitio</label>
    <select id="derive-site" value={siteId} onChange={event => { setSiteId(event.target.value); setPageId('') }}><option value="">Seleccionar</option>
      {sources?.sites.map(site => <option key={site.site_id} value={site.site_id}>{site.name}</option>)}</select>
    <label htmlFor="derive-search">Buscar página libre</label>
    <input id="derive-search" type="search" disabled={!siteId} value={search} onChange={event => setSearch(event.target.value)} />
    <label htmlFor="derive-page">Página</label>
    <select id="derive-page" value={pageId} disabled={!siteId} onChange={event => setPageId(event.target.value)}><option value="">Seleccionar</option>
      {pages.filter(item => item.template_id == null).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
    {sources?.more && <button type="button" onClick={() => void more()}>Mostrar más páginas</button>}
    <SourcesError error={error} retry={retry} what="sitios y páginas" />
    {sources?.page && <p className="field-hint">{free ? `Componentes: ${sources.page.components.map(item => item.label).join(', ') || 'ninguno'}.` : 'La página ya está vinculada a una plantilla.'}</p>}
    <label htmlFor="derive-title-input">Título de la plantilla</label>
    <input id="derive-title-input" value={title} onChange={event => setTitle(event.target.value)} />
    <label htmlFor="derive-mode">Modalidad</label>
    <select id="derive-mode" value={mode} onChange={event => setMode(event.target.value)}><option value="flexible">Flexible</option><option value="fixed">Fija</option></select>
    <button type="button" className="editorial-button" disabled={busy || !free || !title.trim()} onClick={() => void run({ action: 'derive', siteId, pageId, title, mode }, 'Plantilla creada en borrador a partir de la estructura de la página.').then(result => { if (result) { setTitle(''); setPageId(initialPage ?? ''); setSiteId(initialSite ?? ''); setMode('flexible') } })}>Crear plantilla en borrador</button>
    </fieldset>
  </section>
}

function PromoteCard({ busy, run, onDirty, initial }: { busy: boolean; onDirty: (id: string, token: string | null) => void; run: (body: Record<string, unknown>, done: string) => Promise<unknown>
  initial: { site: string | null; page: string | null; instance: string | null } | null }) {
  const [siteId, setSiteId] = useState(initial?.site ?? ''), [pageId, setPageId] = useState(initial?.page ?? ''), [instanceId, setInstanceId] = useState(initial?.instance ?? '')
  const [target, setTarget] = useState(''), [position, setPosition] = useState('end'), [label, setLabel] = useState('')
  const promoteDirty = Boolean(label.trim() || target || position !== 'end' || instanceId !== (initial?.instance ?? '') || siteId !== (initial?.site ?? '') || pageId !== (initial?.page ?? ''))
  useEffect(() => { onDirty('promote', promoteDirty ? `promote:${siteId}:${pageId}:${instanceId}:${target}:${position}:${label}` : null); return () => onDirty('promote', null) }, [promoteDirty, siteId, pageId, instanceId, target, position, label, onDirty])
  const [loaded, setLoaded] = useState<{ target: string; revision: number; slots: Slot[] } | null>(null)
  const [targetError, setTargetError] = useState(''), [targetAttempt, setTargetAttempt] = useState(0)
  const targets = useTemplateList(0)
  const structure = loaded && loaded.target === target ? loaded : null
  const { sources, pages, error, retry, search, setSearch, more } = useSources(siteId, pageId)
  const locals = useMemo(() => sources?.page?.components.filter(item => !item.slot && item.instanceId && item.type !== 'prose') ?? [], [sources])
  const loadedRef = useRef(0)
  useEffect(() => {
    if (!target) return
    const attempt = ++loadedRef.current
    request<Workspace>(`/api/templates/workspace?id=${target}`).then(next => {
      if (attempt !== loadedRef.current) return
      setLoaded(next.selected ? { target, revision: next.selected.revision, slots: next.selected.structure.slots } : null); setTargetError('')
    }, (reason: Error) => { if (attempt === loadedRef.current) { setLoaded(null); setTargetError(reason.message) } })
  }, [target, targetAttempt])
  const [placement, anchor] = position.split(':')
  return <section className="editorial-card" aria-labelledby="promote-title">
    <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    <h2 id="promote-title">Incorporar componente local a una plantilla</h2>
    <p className="field-description">Prepara un borrador de la plantilla con un componente nuevo. Tras revisarlo, aprobarlo otra persona y publicarlo, la página de origen conserva su contenido en ese componente (sin duplicarlo) y las demás páginas lo reciben oculto y vacío. Si el componente ya se había incorporado, vuelve con su misma identidad.</p>
    <label htmlFor="promote-site">Sitio</label>
    <select id="promote-site" value={siteId} onChange={event => { setSiteId(event.target.value); setPageId(''); setInstanceId('') }}><option value="">Seleccionar</option>
      {sources?.sites.map(site => <option key={site.site_id} value={site.site_id}>{site.name}</option>)}</select>
    <label htmlFor="promote-search">Buscar página</label>
    <input id="promote-search" type="search" disabled={!siteId} value={search} onChange={event => setSearch(event.target.value)} />
    <label htmlFor="promote-page">Página</label>
    <select id="promote-page" value={pageId} disabled={!siteId} onChange={event => { setPageId(event.target.value); setInstanceId('') }}><option value="">Seleccionar</option>
      {pages.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
    {sources?.more && <button type="button" onClick={() => void more()}>Mostrar más páginas</button>}
    <SourcesError error={error} retry={retry} what="sitios y páginas" />
    <label htmlFor="promote-instance">Componente local</label>
    <select id="promote-instance" value={instanceId} disabled={!pageId} onChange={event => setInstanceId(event.target.value)}><option value="">Seleccionar</option>
      {locals.map(item => <option key={item.instanceId!} value={item.instanceId!}>{item.index + 1}. {item.label}{item.summary ? `: ${item.summary}` : ''}{item.hidden ? ' (oculto)' : ''}</option>)}</select>
    <label htmlFor="promote-target-search">Buscar plantilla de destino</label>
    <input id="promote-target-search" type="search" value={targets.search} onChange={event => targets.setSearch(event.target.value)} />
    <label htmlFor="promote-template">Plantilla de destino</label>
    <select id="promote-template" value={target} onChange={event => setTarget(event.target.value)}><option value="">Seleccionar</option>
      {targets.list?.items.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
    {targets.list?.more && <button type="button" onClick={() => void targets.more()}>Mostrar más plantillas de destino</button>}
    {targets.error && <p className="field-warning" role="alert">{targets.error} <button type="button" onClick={targets.retry}>Reintentar la lista de plantillas de destino</button></p>}
    {targetError && <p className="field-warning" role="alert">{targetError} <button type="button" onClick={() => setTargetAttempt(value => value + 1)}>Reintentar la carga de la plantilla de destino</button></p>}
    <label htmlFor="promote-position">Posición en la plantilla</label>
    <select id="promote-position" value={position} onChange={event => setPosition(event.target.value)}>
      <option value="start">Al inicio</option>
      {structure?.slots.flatMap(slot => [<option key={`b-${slot.slotId}`} value={`before:${slot.slotId}`}>Antes de «{slot.label}»</option>, <option key={`a-${slot.slotId}`} value={`after:${slot.slotId}`}>Después de «{slot.label}»</option>])}
      <option value="end">Al final</option>
    </select>
    <label htmlFor="promote-label">Nombre del componente en la plantilla</label>
    <input id="promote-label" value={label} onChange={event => setLabel(event.target.value)} />
    <button type="button" className="editorial-button" disabled={busy || !instanceId || !structure} onClick={() => void run({ action: 'promote', id: target, expectedRevision: structure!.revision, siteId, pageId, instanceId, placement,
      ...(anchor ? { anchor } : {}), ...(label.trim() ? { label } : {}) }, 'Incorporación preparada en un borrador de la plantilla.').then(result => { if (result) { setLabel(''); setTarget(''); setPosition('end'); setInstanceId(initial?.instance ?? ''); setSiteId(initial?.site ?? ''); setPageId(initial?.page ?? '') } })}>Preparar incorporación</button>
    </fieldset>
  </section>
}
