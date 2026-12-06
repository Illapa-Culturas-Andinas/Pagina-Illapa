'use client'

import React, { useEffect, useMemo, useState, type ReactNode } from 'react'
import { resolveComposition, type Issue } from '../../editorial/composition/resolve'
import { slotTypeLabel, type TemplateStructure } from '../../editorial/composition/model'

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
  'type-mismatch': 'El tipo no coincide con el del componente de la plantilla.',
  'duplicate-slot': 'Otro componente ya ocupa este componente de la plantilla.',
}
const text = (value: unknown) => typeof value === 'string' && value !== '' ? value : null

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
  const [catalog, setCatalog] = useState<CatalogTemplate[] | null>(null)
  const [error, setError] = useState('')
  const [addType, setAddType] = useState(blocks[0]?.slug ?? '')
  const [addPosition, setAddPosition] = useState('end')
  const [announcement, setAnnouncement] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/templates/catalog' + (pageId ? `?pageId=${encodeURIComponent(pageId)}` : ''), { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const body = await response.json().catch(() => null)
        if (!response.ok) throw new Error(body?.errors?.[0]?.message ?? 'No se pudo cargar el catálogo de plantillas.')
        setCatalog(body.templates as CatalogTemplate[]); setError('')
      }).catch((reason: Error) => { if (!controller.signal.aborted) { setCatalog([]); setError(reason.message) } })
    return () => controller.abort()
  }, [pageId])

  const rows = useMemo(() => (Array.isArray(data.sections) ? data.sections : []) as Data[], [data.sections])
  const templateId = data.template == null || data.template === '' ? null : String(data.template)
  const linked = templateId ? catalog?.find(item => item.id === templateId) ?? null : null
  const structure = useMemo<TemplateStructure | null>(() => linked ? { mode: linked.mode, slots: linked.slots.map(slot => ({ ...slot, type: slot.type as never })) } : null, [linked])
  const resolution = useMemo(() => resolveComposition({ pageId: pageId || null, sections: rows,
    template: linked && structure ? { id: linked.id, version: linked.version, structure } : null }), [rows, linked, structure, pageId])
  const blockOf = (slug: unknown) => blocks.find(block => block.slug === slug)
  const editable = (block: BlockMeta | undefined) => (block?.fields ?? []).filter(field => !['instanceId', 'slot', 'placement', 'anchor'].includes(field.name))
  const setRows = (next: Data[], message: string) => { update({ ...data, sections: next }); setAnnouncement(message) }
  const setRow = (index: number, row: Data) => update({ ...data, sections: rows.map((current, at) => at === index ? row : current) })
  const slotLabel = (slotId: string | null) => slotId ? linked?.slots.find(slot => slot.slotId === slotId)?.label ?? linked?.known.find(slot => slot.slotId === slotId)?.label ?? 'componente retirado' : ''

  const chooseTemplate = (value: string) => {
    update({ ...data, template: value ? Number(value) : null })
    setAnnouncement(value ? 'Plantilla vinculada. Los datos de cada componente se conservan por identidad.' : 'La página vuelve a ser libre. Los datos de la plantilla se conservan sin publicarse.')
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
  const anchorKey = (row: Data) => placementOf(row)
  const moveLocal = (index: number, direction: -1 | 1) => {
    const group = rows.map((row, at) => ({ row, at })).filter(item => !text(item.row.slot) && anchorKey(item.row) === anchorKey(rows[index]))
    const position = group.findIndex(item => item.at === index), target = group[position + direction]
    if (!target) return
    const next = [...rows]; [next[index], next[target.at]] = [next[target.at], next[index]]
    setRows(next, `Componente local movido a la posición ${position + direction + 1} de ${group.length} en su ubicación.`)
  }
  const remove = (index: number, what: string) => {
    if (!window.confirm(`¿Eliminar los datos de ${what} de esta página? Para conservarlos sin publicarlos, use «Oculto en esta página».`)) return
    setRows(rows.filter((_, at) => at !== index), `${what} eliminado.`)
  }
  const promoteHref = (row: Data) => `/admin/plantillas?promover=1&sitio=${encodeURIComponent(siteId)}&pagina=${encodeURIComponent(pageId)}&instancia=${encodeURIComponent(String(row.instanceId ?? ''))}`

  const localCard = (index: number) => {
    const row = rows[index], block = blockOf(row.blockType)
    const label = `Componente local ${index + 1}: ${block?.label ?? String(row.blockType)}`
    return <fieldset key={`local-${index}`} className="composition-local" data-instance-id={String(row.instanceId ?? '')} data-origin="local">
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
        <button type="button" disabled={readOnly} onClick={() => moveLocal(index, -1)}>Subir {label}</button>
        <button type="button" disabled={readOnly} onClick={() => moveLocal(index, 1)}>Bajar {label}</button>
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
      </> : <button type="button" disabled={readOnly || !block} onClick={() => setRows([...rows, { blockType: slot.type, slot: slot.slotId, hidden: false }], `«${slot.label}» activado: complete su contenido.`)}>Activar {slot.label}</button>}
    </fieldset>
  }

  const localsAt = (key: string) => rows.map((row, at) => ({ row, at })).filter(item => !text(item.row.slot) && !resolution.issues.some(issue => issue.index === item.at && issue.kind === 'anchor-missing') &&
    !linked?.slots.some(slot => slot.source?.page === pageId && slot.source.instance === item.row.instanceId) && placementOf(item.row) === key).map(item => localCard(item.at))
  const inactive = resolution.issues

  return <section className="editorial-card composition" aria-labelledby="composition-title" data-testid="page-composition">
    <h2 id="composition-title">Composición de la página</h2>
    <p className="editorial-card-description">El orden y la visibilidad forman parte de la versión que se revisa y publica. Las plantillas globales se publican en su propio módulo.</p>
    <div className="editorial-field">
      <label htmlFor="template">Plantilla global</label>
      <select id="template" disabled={readOnly || catalog === null} value={templateId ?? ''} onChange={event => chooseTemplate(event.target.value)}>
        <option value="">Página libre (sin plantilla)</option>
        {catalog?.map(item => <option key={item.id} value={item.id}>{item.title} · versión {item.version} · {item.mode === 'fixed' ? 'fija' : 'flexible'}</option>)}
        {templateId && catalog && !linked && <option value={templateId}>Plantilla #{templateId} (no publicada)</option>}
      </select>
      {error && <p className="field-warning" role="alert">{error}</p>}
    </div>
    {!templateId ? <>
      {renderFree()}
      {templateAuthority && pageId && <p><a className="editorial-button" href={`/admin/plantillas?derivar=1&sitio=${encodeURIComponent(siteId)}&pagina=${encodeURIComponent(pageId)}`}>Convertir esta página en plantilla global</a></p>}
    </> : !linked ? <p className="editorial-hint">{catalog === null ? 'Cargando la plantilla…' : 'La plantilla no está publicada; elija otra o vuelva a página libre.'}</p> : <>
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
          {blocks.filter(block => block.slug !== 'prose').map(block => <option key={block.slug} value={block.slug}>{block.label}</option>)}
        </select>
        <label htmlFor="composition-add-position">Posición</label>
        <select id="composition-add-position" disabled={readOnly} value={addPosition} onChange={event => setAddPosition(event.target.value)}>
          {positionOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <button type="button" disabled={readOnly || !addType} onClick={() => {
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
        return <li key={`${issue.kind}-${issue.index}`} data-issue={issue.kind}>
          <strong>{label}</strong>{issue.slotId ? ` (${slotLabel(issue.slotId)})` : ''}: {issueLabels[issue.kind]}{issue.hidden ? ' Oculto.' : ''}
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
