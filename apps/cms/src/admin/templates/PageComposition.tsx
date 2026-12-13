'use client'

import React, { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { resolveComposition, type Issue } from '../../editorial/composition/resolve'
import { slotTypeLabel, type TemplateStructure } from '../../editorial/composition/model'
import { componentAllowed, componentProfile } from '../../../../../packages/contracts/components-v1'
import { ComponentCard, type ComponentVisibility } from '../composition/ComponentCard'
import { ComponentInsertion } from '../composition/ComponentInsertion'
import { instanceName, keepKey, rowKey } from '../composition/keys'
import { focusHandleAfterDrop, SortableComponent, SortableComponents } from '../composition/Sortable'
import { moveInGroup } from '../../editorial/composition/reorder'

/** TER-46/47 · Composition of a page inside the editorial workspace: linked
 * template, inherited components with their per-page data and visibility,
 * local components anchored to stable slots, conflicts and the effective
 * order. Every component is a card (ComponentCard) with its position, type,
 * name, origin, visibility and restrictions; components are added only through
 * ComponentInsertion. Order and visibility are editorial data of the revision;
 * the public read applies them. No canvas or visual preview.
 * HU-03 (RF-11, decision of 10/12/2026): the local components of one position
 * are a sortable list (drag handle, Subir, Bajar, Mover al final) and never
 * leave it; the components of the template stay outside every list, so they
 * can be neither moved nor used as a target, and say so. */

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

  const [announcement, setAnnouncement] = useState('')
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  const toggle = (key: string) => setCollapsed(current => {
    const next = new Set(current)
    if (!next.delete(key)) next.add(key)
    return next
  })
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
  // Locals shown at a position: not filling a slot (explicitly or by provenance)
  // and without a conflict (those are listed below with their actions). They are
  // the group a local component is reordered in, with the buttons or by dragging.
  const localIndexes = (key: string) => rows.flatMap((row, at) => !text(row.slot) && !resolution.issues.some(issue => issue.index === at) &&
    !resolution.slots.some(slot => slot.index === at) && placementOf(row) === key ? [at] : [])
  type Control = 'up' | 'down' | 'end' | 'handle'
  const [focusAfterMove, setFocusAfterMove] = useState<{ key: string; control: Control } | null>(null)
  useEffect(() => {
    const pending = focusAfterMove
    if (!pending) return
    // The activated control keeps the focus; if the move disabled it, another
    // movement control of the same component takes it.
    const fallback: Record<Control, Control[]> = { up: ['up', 'down'], down: ['down', 'up'], end: ['end', 'up'], handle: ['handle'] }
    const control = (name: Control) => document.querySelector<HTMLButtonElement>(`[data-move-key="${pending.key}"][data-move="${name}"]`)
    for (const name of fallback[pending.control]) {
      const button = control(name)
      if (button && !button.disabled) { button.focus({ preventScroll: name === 'handle' }); break }
    }
    // After a keyboard drop the library focuses the moved card on the next
    // frame; the handle of the moved component takes the focus back, as in a free page.
    if (pending.control === 'handle') return focusHandleAfterDrop(() => control('handle'))
  }, [focusAfterMove])
  // One move for the buttons and for drag and drop: `target` is the place in
  // the group. Rows of other positions and of the template keep their index.
  const moveLocal = (group: number[], index: number, target: number, control: Control) => {
    if (readOnly) return
    const next = moveInGroup(rows, group, group.indexOf(index), target)
    if (next === rows) return
    setFocusAfterMove({ key: rowKey(rows[index]), control })
    setRows(next as Data[], `Componente local movido a la posición ${target + 1} de ${group.length} en su ubicación.`)
  }
  const remove = (index: number, what: string) => {
    if (!window.confirm(`¿Eliminar los datos de ${what} de esta página? Para conservarlos sin publicarlos, use «Oculto en esta página».`)) return
    setRows(rows.filter((_, at) => at !== index), `${what} eliminado.`)
  }
  const effectivePosition = (index: number) => {
    const at = resolution.entries.findIndex(entry => entry.index === index)
    return at < 0 ? 'sin publicar' : `${at + 1} de ${resolution.entries.length}`
  }
  const profile = componentProfile(data)
  const promoteHref = (row: Data) => `/admin/plantillas?promover=1&sitio=${encodeURIComponent(siteId)}&pagina=${encodeURIComponent(pageId)}&instancia=${encodeURIComponent(String(row.instanceId ?? ''))}`

  const localLabel = (index: number) => `Componente local ${index + 1}: ${blockOf(rows[index].blockType)?.label ?? String(rows[index].blockType)}`
  const localCard = (index: number, group: number[]) => {
    const row = rows[index], block = blockOf(row.blockType), key = rowKey(row)
    const label = localLabel(index)
    const position = group.indexOf(index), last = group.length - 1
    const restrictions = [
      ...(componentAllowed(String(row.blockType ?? ''), profile) ? [] : ['El perfil de la página no admite este tipo de componente.']),
      'Anclado a la estructura de la plantilla: se publica en la posición elegida.',
      'Se reordena solo entre los componentes locales de su misma ubicación; para cambiarlo de ubicación use «Posición».',
    ]
    return <SortableComponent key={key} id={key} label={label} handleProps={{ 'data-move-key': key, 'data-move': 'handle' }}>{sortable => <ComponentCard
      ref={sortable.attach} handle={sortable.handle} style={sortable.style} dragging={sortable.dragging}
      heading={label} typeLabel={block?.label ?? String(row.blockType)} name={instanceName(row)}
      position={effectivePosition(index)} origin="local" visibility={row.hidden === true ? 'hidden' : 'visible'} restrictions={restrictions}
      instanceId={String(row.instanceId ?? '')} expanded={!collapsed.has(key)} onToggle={() => toggle(key)} className="composition-local"
      actions={<div className="row-actions" role="group" aria-label={`Acciones de ${label}`}>
        <button type="button" data-move-key={key} data-move="up" disabled={readOnly || position <= 0} onClick={() => moveLocal(group, index, position - 1, 'up')}>Subir {label}</button>
        <button type="button" data-move-key={key} data-move="down" disabled={readOnly || position >= last} onClick={() => moveLocal(group, index, position + 1, 'down')}>Bajar {label}</button>
        <button type="button" data-move-key={key} data-move="end" disabled={readOnly || position >= last} onClick={() => moveLocal(group, index, last, 'end')}>Mover al final de su ubicación {label}</button>
        <button type="button" disabled={readOnly} onClick={() => remove(index, label)}>Quitar {label}</button>
        {templateAuthority && text(row.instanceId) && pageId && <a className="editorial-button" href={promoteHref(row)}>Incorporar a plantilla global</a>}
      </div>}>
      {renderFields(editable(block), row, next => setRow(index, next), `sections.${index}.`)}
      {structure?.mode === 'flexible' && <div className="editorial-field">
        <label htmlFor={`sections.${index}.position`}>Posición de {label}</label>
        <select id={`sections.${index}.position`} disabled={readOnly} value={placementOf(row)} onChange={event => setPlacement(index, event.target.value)}>
          {positionOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          {!positionOptions.some(option => option.value === placementOf(row)) && <option value={placementOf(row)}>Referencia retirada (conflicto)</option>}
        </select>
      </div>}
    </ComponentCard>}</SortableComponent>
  }

  const slotCard = (slot: CatalogSlot) => {
    const view = resolution.slots.find(item => item.slotId === slot.slotId)
    const index = view?.index
    const row = index === undefined ? undefined : rows[index]
    const block = blockOf(slot.type)
    const visibility: ComponentVisibility = view?.state === 'visible' ? 'visible' : view?.state === 'hidden' ? 'hidden' : view?.state === 'mismatch' ? 'conflict' : 'empty'
    const state = view?.state === 'visible' ? 'Visible' : view?.state === 'hidden' ? 'Oculto en esta página' : view?.state === 'mismatch' ? 'Tipo incompatible' : 'Sin contenido (no se publica)'
    const restrictions = [`Tipo y posición definidos por la plantilla${linked ? ` «${linked.title}»` : ''}; los datos pertenecen solo a esta página.`,
      'Posición fija: el orden lo decide la plantilla; este componente no se puede mover ni recibe componentes arrastrados.',
      ...(componentAllowed(slot.type, profile) ? [] : ['El perfil de la página no admite este tipo de componente.'])]
    const key = `slot:${slot.slotId}`
    return <ComponentCard key={slot.slotId} heading={`${slot.label} · ${slotTypeLabel(slot.type)} (plantilla)`} typeLabel={slotTypeLabel(slot.type)}
      name={slot.label} position={index === undefined ? 'sin publicar' : effectivePosition(index)} origin="template" originDetail={linked?.title}
      visibility={visibility} restrictions={restrictions} slotId={slot.slotId} instanceId={row ? String(row.instanceId ?? '') : undefined}
      expanded={!collapsed.has(key)} onToggle={() => toggle(key)} className="composition-slot" fixed="Posición fija"
      actions={row && index !== undefined ? <div className="row-actions" role="group" aria-label={`Acciones de ${slot.label}`}>
        <button type="button" disabled={readOnly} onClick={() => remove(index, `«${slot.label}»`)}>Quitar contenido de {slot.label}</button>
      </div> : undefined}>
      <p className="field-hint" data-testid={`slot-state-${slot.slotId}`}>Estado: {state}</p>
      {row && index !== undefined
        ? renderFields(editable(block), row, next => setRow(index, next), `sections.${index}.`)
        : <button type="button" disabled={readOnly || !block || !componentAllowed(slot.type, profile)} onClick={() => setRows([...rows, { blockType: slot.type, slot: slot.slotId, hidden: false }], `«${slot.label}» activado: complete su contenido.`)}>Activar {slot.label}</button>}
    </ComponentCard>
  }

  // The locals of one position are one sortable list: dragging cannot leave it.
  const localsAt = (key: string) => {
    const group = localIndexes(key)
    if (group.length === 0) return null
    const where = (index: number) => `posición ${group.indexOf(index) + 1} de ${group.length} en su ubicación`
    return <SortableComponents key={`locals:${key}`} ids={group.map(index => rowKey(rows[index]))} disabled={readOnly}
      onPickUp={at => setAnnouncement(`${localLabel(group[at])} levantado, ${where(group[at])}. Suéltelo sobre otro componente local de la misma ubicación.`)}
      onMove={(from, to) => from === to ? setAnnouncement(`Soltado sin cambios: ${localLabel(group[from])} sigue en la ${where(group[from])}.`) : moveLocal(group, group[from], to, 'handle')}
      onCancel={at => setAnnouncement(`Movimiento cancelado: ${localLabel(group[at])} sigue en la ${where(group[at])}.`)}>
      {group.map(index => localCard(index, group))}
    </SortableComponents>
  }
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
      <p className="field-hint" data-testid="reorder-hint">Los componentes de la plantilla tienen la posición fija. {linked.mode === 'flexible' ? 'Los componentes locales de una misma ubicación se reordenan arrastrándolos por su asa (⠿) o con Subir, Bajar y Mover al final; el orden se guarda con el borrador.' : 'En una plantilla fija no hay nada que reordenar.'}</p>
      <div className="composition-structure">
        {structure?.mode === 'flexible' && localsAt('start')}
        {linked.slots.map(slot => <React.Fragment key={slot.slotId}>
          {structure?.mode === 'flexible' && localsAt(`before:${slot.slotId}`)}
          {slotCard(slot)}
          {structure?.mode === 'flexible' && localsAt(`after:${slot.slotId}`)}
        </React.Fragment>)}
        {structure?.mode === 'flexible' && localsAt('end')}
      </div>
      {linked.mode === 'flexible' && <ComponentInsertion id="composition-add" readOnly={readOnly} positions={positionOptions}
        types={blocks.filter(block => block.slug !== 'prose' && componentAllowed(block.slug, profile))}
        onAdd={(type, position) => {
          const [placement, anchor] = (position ?? 'end').split(':')
          setRows([...rows, { blockType: type, placement, anchor: anchor || null, hidden: false }], 'Componente local añadido.')
        }} />}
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
