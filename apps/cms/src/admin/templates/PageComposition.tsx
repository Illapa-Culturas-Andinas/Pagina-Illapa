'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { resolveComposition, type Issue } from '../../editorial/composition/resolve'
import { slotTypeLabel, type TemplateStructure } from '../../editorial/composition/model'
import { componentAllowed, componentProfile } from '../../../../../packages/contracts/components-v1'

/** TER-46/47 · Composition of a page inside the editorial workspace: linked
 * template, inherited components with their per-page data and visibility,
 * local components anchored to stable slots, conflicts and the effective
 * order. Order and visibility are editorial data of the revision; the public
 * read applies them. No canvas, drag and drop or visual preview. */

type Data = Record<string, unknown>
type FieldMeta = { name: string; type: string; label?: string; fields?: FieldMeta[] }
type BlockMeta = { slug: string; label: string; fields: FieldMeta[] }
type CatalogSlot = { slotId: string; type: string; label: string; schemaVersion: number; source?: { page: string; instance: string } }
type CatalogTemplate = { id: string; title: string; version: number; mode: 'fixed' | 'flexible'; slots: CatalogSlot[]; known: { slotId: string; type: string; label: string }[] }

const issueLabels: Record<Issue['kind'], string> = {
  'anchor-missing': 'Su componente de referencia ya no existe en la plantilla publicada.',
  'fixed-template': 'La plantilla es fija: este componente local no se publica.',
  'retired-slot': 'Datos conservados de un componente retirado de la plantilla; vuelven a mostrarse si se restaura.',
  'unbound-slot': 'Datos conservados de una plantilla anterior; no se publican en una página libre.',
  'type-mismatch': 'El tipo o la versión no coincide con el del componente de la plantilla.',
  'duplicate-slot': 'Otro componente ya ocupa este componente de la plantilla.',
  'duplicate-source': 'La plantilla repite el origen de este componente; se muestra una sola vez.',
}
const text = (value: unknown) => typeof value === 'string' && value !== '' ? value : null

/** Stable keys: the instance identity, or a client key for a component not yet
 * saved (carried over when its data is edited), so reordering keeps the state
 * and focus of each card. Keyed by the row object; never sent to the server. */
const clientKeys = new WeakMap<object, string>()
let clientKeyCount = 0
const rowKey = (row: Data) => text(row.instanceId) ?? clientKeys.get(row) ?? (() => {
  const key = `nuevo-${++clientKeyCount}`; clientKeys.set(row, key); return key
})()
const keepKey = (from: Data | undefined, to: Data) => { const key = from && clientKeys.get(from); if (key) clientKeys.set(to, key) }

async function getJSON<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal })
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.errors?.[0]?.message ?? 'No se pudo cargar el catálogo de plantillas.')
  return body as T
}

export function PageComposition({ data, update, blocks, readOnly, siteId, pageId, templateAuthority, renderFields, renderFree }: {
  data: Data
  update: (next: Data) => void
  blocks: BlockMeta[]
  readOnly: boolean
  siteId: string
  pageId: string
  templateAuthority: boolean
  renderFields: (fields: FieldMeta[], row: Data, update: (row: Data) => void, prefix: string) => ReactNode
  renderFree: () => ReactNode
}) {
  const pageQuery = pageId ? `&pageId=${encodeURIComponent(pageId)}` : ''
  // Searchable, paginated catalog for choosing a template.
  const [search, setSearch] = useState('')
  const [catalog, setCatalog] = useState<{ items: CatalogTemplate[]; more: boolean } | null>(null)
  const [catalogError, setCatalogError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const loadCatalog = useCallback((offset: number, signal?: AbortSignal) =>
    getJSON<{ templates: CatalogTemplate[]; more: boolean }>(`/api/templates/catalog?q=${encodeURIComponent(search)}&offset=${offset}${pageQuery}`, signal), [search, pageQuery])
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => loadCatalog(0, controller.signal).then(body => { setCatalog({ items: body.templates, more: body.more }); setCatalogError('') },
      (reason: Error) => { if (!controller.signal.aborted) { setCatalog(current => current ?? { items: [], more: false }); setCatalogError(reason.message) } }), 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [loadCatalog, attempt])
  const loadMore = () => catalog && loadCatalog(catalog.items.length).then(body => setCatalog({ items: [...catalog.items, ...body.templates.filter(item => !catalog.items.some(old => old.id === item.id))], more: body.more }),
    (reason: Error) => setCatalogError(reason.message))

  const rows = useMemo(() => (Array.isArray(data.sections) ? data.sections : []) as Data[], [data.sections])
  const templateId = data.template == null || data.template === '' ? null : String(data.template)
  // The linked template is read by its ID: never "unpublished" because it is
  // outside the first page of the catalog (M5).
  const [linkedState, setLinkedState] = useState<{ id: string; template: CatalogTemplate | null; error: string } | null>(null)
  const [linkedAttempt, setLinkedAttempt] = useState(0)
  useEffect(() => {
    if (!templateId) return
    const controller = new AbortController()
    getJSON<{ template: CatalogTemplate | null }>(`/api/templates/catalog?id=${encodeURIComponent(templateId)}${pageQuery}`, controller.signal)
      .then(body => setLinkedState({ id: templateId, template: body.template, error: '' }),
        (reason: Error) => { if (!controller.signal.aborted) setLinkedState({ id: templateId, template: null, error: reason.message }) })
    return () => controller.abort()
  }, [templateId, pageQuery, linkedAttempt])
  const linkedLoaded = linkedState && linkedState.id === templateId ? linkedState : null
  const linked = linkedLoaded?.template ?? null

  const [addType, setAddType] = useState(blocks[0]?.slug ?? '')
  const [addPosition, setAddPosition] = useState('end')
  const [announcement, setAnnouncement] = useState('')
  const structure = useMemo<TemplateStructure | null>(() => linked ? { mode: linked.mode, slots: linked.slots.map(slot => ({ ...slot, type: slot.type as never })) } : null, [linked])
  const resolution = useMemo(() => resolveComposition({ pageId: pageId || null, sections: rows,
    template: linked && structure ? { id: linked.id, version: linked.version, structure } : null }), [rows, linked, structure, pageId])
  const blockOf = (slug: unknown) => blocks.find(block => block.slug === slug)
  const editable = (block: BlockMeta | undefined) => (block?.fields ?? []).filter(field => !['instanceId', 'slot', 'placement', 'anchor', 'schemaVersion'].includes(field.name))

  const setRows = (next: Data[], message: string) => { update({ ...data, sections: next }); setAnnouncement(message) }
  const setRow = (index: number, row: Data) => {
    keepKey(rows[index], row)
    update({ ...data, sections: rows.map((current, at) => at === index ? row : current) })
  }
  const slotLabel = (slotId: string | null) => slotId ? linked?.slots.find(slot => slot.slotId === slotId)?.label ?? linked?.known.find(slot => slot.slotId === slotId)?.label ?? 'componente de otra plantilla' : ''

  // M1: changing template keeps every instance; data of the former template
  // stays inactive (retained, never published) and comes back if it is linked again.
  const chooseTemplate = (value: string) => {
    const retained = rows.filter(row => text(row.slot)).length
    update({ ...data, template: value ? Number(value) : null })
    setAnnouncement(value
      ? `Plantilla vinculada. Los datos se asocian por identidad de componente${retained ? `; ${retained} componentes de otra plantilla quedan conservados e inactivos` : ''}.`
      : 'La página vuelve a ser libre. Los datos de la plantilla se conservan sin publicarse.')
  }
  const placementOf = (row: Data) => {
    const placement = text(row.placement) ?? 'end'
    return placement === 'before' || placement === 'after' ? `${placement}:${text(row.anchor) ?? ''}` : placement
  }
  const setPlacement = (index: number, value: string) => {
    const [placement, anchor] = value.split(':')
    setRow(index, { ...rows[index], placement, anchor: anchor || null })
  }
  const positions = (linked?.slots ?? []).flatMap(slot => [
    { value: `before:${slot.slotId}`, label: `Antes de «${slot.label}»` }, { value: `after:${slot.slotId}`, label: `Después de «${slot.label}»` }])
  const positionOptions = [{ value: 'start', label: 'Al inicio' }, ...positions, { value: 'end', label: 'Al final' }]
  const groupOf = (index: number) => rows.map((row, at) => ({ row, at })).filter(item => !text(item.row.slot) && placementOf(item.row) === placementOf(rows[index]))
  const focusAfterMove = useRef<{ key: string; direction: -1 | 1 } | null>(null)
  useEffect(() => {
    const pending = focusAfterMove.current
    if (!pending) return
    focusAfterMove.current = null
    const find = (direction: number) => document.querySelector<HTMLButtonElement>(`[data-move-key="${pending.key}"][data-direction="${direction}"]`)
    const button = find(pending.direction)
    ;(button && !button.disabled ? button : find(-pending.direction))?.focus()
  })
  const moveLocal = (index: number, direction: -1 | 1) => {
    const group = groupOf(index)
    const position = group.findIndex(item => item.at === index), target = group[position + direction]
    if (!target) return
    const next = [...rows]; [next[index], next[target.at]] = [next[target.at], next[index]]
    focusAfterMove.current = { key: rowKey(rows[index]), direction }
    setRows(next, `Componente local movido a la posición ${position + direction + 1} de ${group.length} en su ubicación.`)
  }
  const remove = (index: number, what: string) => {
    if (!window.confirm(`¿Eliminar los datos de ${what} de esta página? Para conservarlos sin publicarlos, use «Oculto en esta página».`)) return
    setRows(rows.filter((_, at) => at !== index), `${what} eliminado.`)
  }
  const promoteHref = (row: Data) => `/admin/plantillas?promover=1&sitio=${encodeURIComponent(siteId)}&pagina=${encodeURIComponent(pageId)}&instancia=${encodeURIComponent(String(row.instanceId ?? ''))}`

  const localCard = (index: number) => {
    const row = rows[index], block = blockOf(row.blockType), key = rowKey(row)
    const label = `Componente local ${index + 1}: ${block?.label ?? String(row.blockType)}`
    const group = groupOf(index), position = group.findIndex(item => item.at === index)
    return <fieldset key={key} className="composition-local" data-instance-id={String(row.instanceId ?? '')} data-origin="local">
      <legend>{label}</legend>
      {renderFields(editable(block), row, next => setRow(index, next), `sections.${index}.`)}
      {structure?.mode === 'flexible' && <div className="editorial-field">
        <label htmlFor={`sections.${index}.position`}>Posición de {label}</label>
        <select id={`sections.${index}.position`} disabled={readOnly} value={placementOf(row)} onChange={event => setPlacement(index, event.target.value)}>
          {positionOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          {!positionOptions.some(option => option.value === placementOf(row)) && <option value={placementOf(row)}>Referencia retirada (conflicto)</option>}
        </select>
      </div>}
      <div className="row-actions" role="group" aria-label={`Acciones de ${label}`}>
        <button type="button" data-move-key={key} data-direction="-1" disabled={readOnly || position <= 0} onClick={() => moveLocal(index, -1)}>Subir {label}</button>
        <button type="button" data-move-key={key} data-direction="1" disabled={readOnly || position < 0 || position >= group.length - 1} onClick={() => moveLocal(index, 1)}>Bajar {label}</button>
        <button type="button" disabled={readOnly} onClick={() => remove(index, label)}>Quitar {label}</button>
        {templateAuthority && text(row.instanceId) && pageId && <a className="editorial-button" href={promoteHref(row)}>Incorporar a plantilla global</a>}
      </div>
    </fieldset>
  }

  const slotCard = (slot: CatalogSlot) => {
    const view = resolution.slots.find(item => item.slotId === slot.slotId)
    const index = view?.index
    const row = index === undefined ? undefined : rows[index]
    const block = blockOf(slot.type)
    const state = view?.state === 'visible' ? 'Visible' : view?.state === 'hidden' ? 'Oculto en esta página' : view?.state === 'mismatch' ? 'Tipo incompatible' : 'Sin contenido (no se publica)'
    return <fieldset key={slot.slotId} className="composition-slot" data-slot-id={slot.slotId} data-origin="template">
      <legend>{slot.label} · {slotTypeLabel(slot.type)} (plantilla)</legend>
      <p className="field-hint" data-testid={`slot-state-${slot.slotId}`}>Estado: {state}</p>
      {row && index !== undefined ? <>
        {renderFields(editable(block), row, next => setRow(index, next), `sections.${index}.`)}
        <div className="row-actions" role="group" aria-label={`Acciones de ${slot.label}`}>
          <button type="button" disabled={readOnly} onClick={() => remove(index, `«${slot.label}»`)}>Quitar contenido de {slot.label}</button>
        </div>
      </> : <button type="button" disabled={readOnly || !block || !componentAllowed(slot.type, componentProfile(data))} onClick={() => setRows([...rows, { blockType: slot.type, slot: slot.slotId, hidden: false }], `«${slot.label}» activado: complete su contenido.`)}>Activar {slot.label}</button>}
    </fieldset>
  }

  // Locals of a position: not filling a slot (explicitly or by provenance) and
  // without a conflict (those are listed below with their actions).
  const localsAt = (key: string) => rows.map((row, at) => ({ row, at })).filter(item => !text(item.row.slot) && !resolution.issues.some(issue => issue.index === item.at) &&
    !resolution.slots.some(slot => slot.index === item.at) && placementOf(item.row) === key).map(item => localCard(item.at))
  const inactive = resolution.issues
  const options = catalog?.items ?? []

  return <section className="editorial-card composition" aria-labelledby="composition-title" data-testid="page-composition">
    <h2 id="composition-title">Composición de la página</h2>
    <p className="editorial-card-description">El orden y la visibilidad forman parte de la versión que se revisa y publica. Las plantillas globales se publican en su propio módulo.</p>
    <div className="editorial-field">
      <label htmlFor="template-search">Buscar plantilla publicada</label>
      <input id="template-search" type="search" disabled={readOnly} value={search} onChange={event => setSearch(event.target.value)} />
      <label htmlFor="template">Plantilla global</label>
      <select id="template" disabled={readOnly || catalog === null} value={templateId ?? ''} onChange={event => chooseTemplate(event.target.value)}>
        <option value="">Página libre (sin plantilla)</option>
        {options.map(item => <option key={item.id} value={item.id}>{item.title} · versión {item.version} · {item.mode === 'fixed' ? 'fija' : 'flexible'}</option>)}
        {templateId && !options.some(item => item.id === templateId) && <option value={templateId}>{linked ? `${linked.title} · versión ${linked.version} · ${linked.mode === 'fixed' ? 'fija' : 'flexible'}` : linkedLoaded && !linkedLoaded.error ? `Plantilla #${templateId} (no publicada)` : `Plantilla #${templateId}`}</option>}
      </select>
      {catalog?.more && <button type="button" disabled={readOnly} onClick={() => void loadMore()}>Mostrar más plantillas</button>}
      {catalogError && <p className="field-warning" role="alert">{catalogError} <button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar la carga del catálogo</button></p>}
    </div>
    {!templateId ? <>
      {renderFree()}
      {templateAuthority && pageId && <p><a className="editorial-button" href={`/admin/plantillas?derivar=1&sitio=${encodeURIComponent(siteId)}&pagina=${encodeURIComponent(pageId)}`}>Convertir esta página en plantilla global</a></p>}
    </> : !linked ? <div className="editorial-hint">
      {!linkedLoaded ? <p>Cargando la plantilla…</p> : linkedLoaded.error
        ? <p role="alert">{linkedLoaded.error} <button type="button" onClick={() => setLinkedAttempt(value => value + 1)}>Reintentar la carga de la plantilla</button></p>
        : <p>La plantilla no está publicada; elija otra o vuelva a página libre.</p>}
    </div> : <>
      <p className="editorial-hint">Plantilla {linked.mode === 'fixed' ? 'fija: la estructura no admite componentes locales' : 'flexible: puede añadir componentes locales anclados'}. Los componentes nuevos de la plantilla llegan ocultos y sin contenido.</p>
      <div className="composition-structure">
        {structure?.mode === 'flexible' && localsAt('start')}
        {linked.slots.map(slot => <React.Fragment key={slot.slotId}>
          {structure?.mode === 'flexible' && localsAt(`before:${slot.slotId}`)}
          {slotCard(slot)}
          {structure?.mode === 'flexible' && localsAt(`after:${slot.slotId}`)}
        </React.Fragment>)}
        {structure?.mode === 'flexible' && localsAt('end')}
      </div>
      {linked.mode === 'flexible' && <fieldset className="composition-add">
        <legend>Añadir componente local</legend>
        <label htmlFor="composition-add-type">Tipo</label>
        <select id="composition-add-type" disabled={readOnly} value={addType} onChange={event => setAddType(event.target.value)}>
          {blocks.filter(block => block.slug !== 'prose' && componentAllowed(block.slug, componentProfile(data))).map(block => <option key={block.slug} value={block.slug}>{block.label}</option>)}
        </select>
        <label htmlFor="composition-add-position">Posición</label>
        <select id="composition-add-position" disabled={readOnly} value={addPosition} onChange={event => setAddPosition(event.target.value)}>
          {positionOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <button type="button" disabled={readOnly || !addType || !componentAllowed(addType, componentProfile(data))} onClick={() => {
          const [placement, anchor] = addPosition.split(':')
          setRows([...rows, { blockType: addType, placement, anchor: anchor || null, hidden: false }], 'Componente local añadido.')
        }}>Añadir componente local</button>
      </fieldset>}
    </>}
    {templateId && inactive.length > 0 && <section aria-labelledby="composition-issues" className="composition-issues">
      <h3 id="composition-issues">Conflictos y datos conservados</h3>
      <ul>{inactive.map(issue => {
        const row = rows[issue.index]
        const label = `${blockOf(row?.blockType)?.label ?? String(row?.blockType)} ${issue.index + 1}`
        const foreign = issue.kind === 'retired-slot' && !!issue.slotId && !linked?.known.some(slot => slot.slotId === issue.slotId)
        return <li key={`${issue.kind}-${row ? rowKey(row) : issue.index}`} data-issue={foreign ? 'foreign-slot' : issue.kind}>
          <strong>{label}</strong>{issue.slotId ? ` (${slotLabel(issue.slotId)})` : ''}: {foreign ? 'Datos conservados de otra plantilla: inactivos en esta, vuelven a mostrarse si la página se vincula de nuevo a aquella.' : issueLabels[issue.kind]}{issue.hidden ? ' Oculto.' : ''}
          {issue.kind === 'anchor-missing' && <button type="button" disabled={readOnly} onClick={() => setRow(issue.index, { ...row, placement: 'end', anchor: null })}>Mover {label} al final</button>}
          {(issue.kind === 'fixed-template' || issue.kind === 'duplicate-slot' || issue.kind === 'type-mismatch') && !issue.hidden &&
            <button type="button" disabled={readOnly} onClick={() => setRow(issue.index, { ...row, hidden: true })}>Ocultar {label}</button>}
          <button type="button" disabled={readOnly} onClick={() => remove(issue.index, label)}>Eliminar datos de {label}</button>
        </li>
      })}</ul>
    </section>}
    <section aria-labelledby="composition-order" className="composition-order">
      <h3 id="composition-order">Orden efectivo al publicar</h3>
      {resolution.entries.length ? <ol data-testid="effective-order">{resolution.entries.map(entry => <li key={entry.instanceId} data-origin={entry.origin}>
        {entry.slotId ? `${slotLabel(entry.slotId)} (plantilla)` : `${blockOf(entry.row.blockType)?.label ?? String(entry.row.blockType)} (local)`}
      </li>)}</ol> : <p>Ningún componente visible.</p>}
    </section>
    <p className="sr-only" aria-live="polite">{announcement}</p>
  </section>
}
