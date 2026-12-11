'use client'

/** Generic field renderer of the editorial workspace: it renders the field
 * descriptors the server projects (editorial/workspace.ts clientField) for any
 * registered model. Presentation only; the editorial command validates input.
 * The `sections` blocks of a page are shown as component cards (composition)
 * and every block list adds components through ComponentInsertion.
 * HU-03: those cards are a sortable list (drag handle, Subir, Bajar and Mover
 * al final); every move goes through `moveTo` and only changes the draft. */
import React, { useEffect, useRef, useState } from 'react'

import { StructuredEditor } from '../StructuredEditor'
import { ComponentCard } from '../composition/ComponentCard'
import { ComponentInsertion } from '../composition/ComponentInsertion'
import { instanceName, keepKey, rowKey } from '../composition/keys'
import { SortableComponent, SortableComponents } from '../composition/Sortable'
import { moveRow } from '../../editorial/composition/reorder'
import { componentAllowed, componentProfile } from '../../../../../packages/contracts/components-v1'
import { pageProfiles } from '../../collections/content/fields'

export type Data = Record<string, unknown>
export type MediaKind = 'image' | 'document'
export type Choice = { id: number; title: string; label?: string; description?: string; kind?: MediaKind; state?: string; pageKind?: string }
export type Choices = Record<string, Choice[]>
export type BlockMeta = { slug: string; label: string; description?: string; fields: Field[] }
export type Field = {
  pageProfile?: string
  settingsLinkPart?: 'kind' | 'target' | 'external'
  name: string
  type: string
  label?: string
  description?: string
  defaultValue?: boolean
  step?: 1 | 'any'
  min?: number
  max?: number
  required?: boolean
  fields?: Field[]
  blocks?: BlockMeta[]
  options?: (string | { label: string; value: string })[]
  relationTo?: string | string[]
  hasMany?: boolean
  mediaKind?: MediaKind
  approvedMedia?: boolean
  mediaUsageField?: 'usage'
}
export const labels: Record<string, string> = { slug: 'Slug', sortOrder: 'Orden editorial', image: 'Imagen', media: 'Medios', category: 'Categoría', tag: 'Etiqueta', item: 'Elemento', 'site-settings': 'Ajustes del sitio', tagline: 'Lema', contactName: 'Nombre de contacto', contactEmail: 'Correo de contacto', contactPhone: 'Teléfono de contacto', mainNavigation: 'Navegación principal', footerNavigation: 'Navegación del pie', seoTitle: 'Título SEO', seoDescription: 'Descripción SEO', title: 'Título', summary: 'Resumen', body: 'Contenido', pathname: 'Ruta propuesta', routeChange: 'Cambio de URL publicada', reason: 'Motivo', decision: 'Decisión', note: 'Impacto y plan de enlaces', seo: 'SEO', description: 'Descripción', indexIntent: 'Intención de indexación', reviewAt: 'Próxima revisión', productIdentity: 'Identidad de producto', durationDays: 'Duración (días)', itinerary: 'Itinerario', stage: 'Etapa', inclusions: 'Inclusiones', exclusions: 'Exclusiones', difficulty: 'Dificultad', faq: 'Preguntas frecuentes', question: 'Pregunta', answer: 'Respuesta', parent: 'Término superior', categories: 'Categorías', tags: 'Etiquetas', geographicDescription: 'Información geográfica', activityIdentity: 'Identidad de actividad', tours: 'Tours', destinations: 'Destinos', experiences: 'Experiencias', articles: 'Artículos', pages: 'Páginas', contextualLinks: 'Enlaces contextuales', target: 'Contenido relacionado', highlights: 'Destacados (orden editorial)', caption: 'Leyenda', primaryTopic: 'Tema principal', searchIntent: 'Intención de búsqueda', authorName: 'Autor', editorialKind: 'Tipo editorial', sources: 'Fuentes', pageKind: 'Tipo de página', sections: 'Bloques aprobados', items: 'Selección de contenido', heading: 'Encabezado', mediaReferences: 'Referencias de medios (TER-11)', assetReference: 'Referencia de activo', rightsEvidence: 'Evidencia de autorización', alt: 'Texto alternativo', usage: 'Uso', commercialReference: 'Referencia comercial', verificationEvidence: 'Evidencia verificada', label: 'Etiqueta', market: 'Mercado' }
export const label = (key: string) => labels[key] ?? key
Object.assign(labels, { openGraphTitle: 'Título social (Open Graph)', openGraphDescription: 'Descripción social', consultedAt: 'Fecha de consulta', reviewedAt: 'Fecha de revisión', contentUpdatedAt: 'Fecha de actualización', cta: 'Llamada a la acción', url: 'URL de la fuente' })
Object.assign(labels, { asset: 'Medio gobernado', primaryCategory: 'Categoría principal', pageKind: 'Perfil de contenido', level: 'Nivel', style: 'Estilo', kind: 'Tipo', page: 'Página', stages: 'Etapas', day: 'Día', columns: 'Columnas', rows: 'Filas', cells: 'Celdas', value: 'Valor' })
const optionLabels: Record<string, string> = { index: 'Indexar (intención editorial)', noindex: 'No indexar', unspecified: 'Sin especificar', replace: 'Sustituir URL', 'redirect-proposal': 'Proponer redirección (sin activarla)', guide: 'Guía', pillar: 'Pilar', cluster: 'Artículo de cluster', comparison: 'Comparativa', easy: 'Fácil', moderate: 'Moderada', challenging: 'Exigente', expert: 'Experto', gallery: 'Galería (imagen)', social: 'Imagen social', prose: 'Texto', selection: 'Selección editorial' }
Object.assign(optionLabels, { document: 'Documento privado (PDF)' })
Object.assign(optionLabels, Object.fromEntries(pageProfiles.map(({ value, label }) => [value, label])))
Object.assign(optionLabels, { bullet: 'Viñetas', number: 'Numerada', internal: 'Página de este sitio', external: 'Sitio externo (https)' })

const mediaKindLabel = (kind?: string) => kind === 'document' ? 'PDF (documento)' : kind === 'image' ? 'Imagen' : 'Medio'
const mediaKindShort = (kind?: string) => kind === 'document' ? 'PDF' : kind === 'image' ? 'Imagen' : ''
const mediaStateLabel = (state?: string) => ({ draft: 'borrador', 'in-review': 'en revisión', approved: 'aprobado', published: 'publicado' }[state ?? ''] ?? state ?? '')
const mediaUsageKind = (usage: unknown): MediaKind | undefined => usage === 'document' ? 'document' : usage === 'gallery' || usage === 'social' || usage === 'hero' ? 'image' : undefined
/** Payload fills an English default label from the field name; only an explicit, different label wins over the Spanish catalogue. */
const customLabel = (field: Field) => field.label && field.label.replace(/[^a-z0-9]/gi, '').toLowerCase() !== field.name.replace(/[^a-z0-9]/gi, '').toLowerCase() ? field.label : undefined
const fieldLabel = (field: Field, collection: string) => field.name === 'parent' && collection === 'destinations'
  ? 'Destino padre'
  : field.name === 'title' && collection === 'site-settings'
    ? field.label ?? label(field.name)
    : customLabel(field) ?? labels[field.name] ?? field.label ?? field.name
const fieldTitle = (field: Field, collection: string) => fieldLabel(field, collection) + (field.required ? ' *' : '')
const describedIds = (...ids: (string | undefined)[]) => { const list = ids.filter(Boolean); return list.length ? list.join(' ') : undefined }

function RepeatableField({ id, title, baseLabel, field, rows, setRows, choices, readOnly, collection, profile, composition }: {
  id: string; title: string; baseLabel: string; field: Field; rows: Data[]; setRows: (next: Data[]) => void; choices: Choices | undefined; readOnly: boolean; collection: string; profile?: string
  /** The `sections` of a page: each row is a component card (TER-46/47). */
  composition?: boolean
}) {
  // Bump version only on row reorder/removal so nested Lexical editors re-initialize cleanly without losing focus while typing.
  const [version, setVersion] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  type Control = 'up' | 'down' | 'end' | 'remove' | 'handle'
  const pendingFocus = useRef<{ index: number; control: Control | 'add' | 'row' } | null>(null)
  const controlRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map())
  const rowRefs = useRef<Map<number, HTMLFieldSetElement>>(new Map())
  const addRef = useRef<HTMLButtonElement | null>(null)
  const setControlRef = (index: number, control: Control) => (node: HTMLButtonElement | null) => {
    const refKey = `${index}:${control}`
    if (node) controlRefs.current.set(refKey, node)
    else controlRefs.current.delete(refKey)
  }
  const setRowRef = (index: number) => (node: HTMLFieldSetElement | null) => {
    if (node) rowRefs.current.set(index, node)
    else rowRefs.current.delete(index)
  }

  useEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    pendingFocus.current = null
    if (target.control === 'add') {
      if (addRef.current && !addRef.current.disabled) addRef.current.focus()
      return
    }
    if (target.control === 'row') {
      // A component card belongs to the sortable list, which owns its element reference.
      (rowRefs.current.get(target.index) ?? document.getElementById(`${id}.${target.index}.legend`)?.closest('fieldset'))?.focus()
      return
    }
    // The activated control keeps the focus; if the move disabled it, the
    // alternative movement control of the same row takes it.
    const candidates: Control[] = target.control === 'up'
      ? ['up', 'down', 'remove']
      : target.control === 'down'
        ? ['down', 'up', 'remove']
        : target.control === 'end'
          ? ['end', 'up', 'remove']
          : target.control === 'handle'
            ? ['handle', 'up', 'down']
            : ['remove', 'up', 'down']
    for (const control of candidates) {
      const button = controlRefs.current.get(`${target.index}:${control}`)
      if (button && !button.disabled) { button.focus(); break }
    }
    // After a keyboard drag the library focuses the remounted card on the next
    // frame; the handle of the moved component takes the focus back.
    if (target.control !== 'handle') return
    const frame = requestAnimationFrame(() => setTimeout(() => controlRefs.current.get(`${target.index}:handle`)?.focus({ preventScroll: true })))
    return () => cancelAnimationFrame(frame)
  }, [version, rows.length, id])

  const blockOf = (row: Data) => field.type === 'blocks' ? field.blocks?.find(block => block.slug === row.blockType) : undefined
  const rowLabel = (row: Data, index: number) => {
    const blockMeta = blockOf(row)
    return blockMeta ? `${index + 1} ${blockMeta.label}` : `${index + 1} · ${baseLabel}`
  }

  // One move for the buttons and for drag and drop: the row goes to `target`
  // and the ones in between shift. It changes the draft only; nothing is saved.
  const moveTo = (index: number, target: number, control: Control) => {
    if (readOnly) return
    const next = moveRow(rows, index, target)
    if (next === rows) return
    pendingFocus.current = { index: target, control }
    setVersion(previous => previous + 1)
    setAnnouncement(`${rowLabel(rows[index], index)} movido a la posición ${target + 1} de ${rows.length}.`)
    setRows(next as Data[])
  }
  const stays = (index: number, why: string) => setAnnouncement(`${why}: ${rowLabel(rows[index], index)} sigue en la posición ${index + 1} de ${rows.length}.`)

  const removeRow = (index: number) => {
    if (readOnly) return
    const next = rows.filter((_, at) => at !== index)
    pendingFocus.current = next.length > 0 ? { index: Math.min(index, next.length - 1), control: 'remove' } : { index: 0, control: 'add' }
    setVersion(previous => previous + 1)
    setAnnouncement(`${rowLabel(rows[index], index)} quitado. Quedan ${next.length}.`)
    setRows(next)
  }

  const menuKind = field.fields?.find(child => child.settingsLinkPart === 'kind')
  const addRow = (initial: Data, addedLabel: string) => {
    if (readOnly) return
    const next = [...rows, initial]
    pendingFocus.current = { index: next.length - 1, control: 'row' }
    setAnnouncement(`${addedLabel} añadido en la posición ${next.length}.`)
    setRows(next)
  }
  const updateRow = (index: number, next: Data) => { keepKey(rows[index], next); setRows(rows.map((current, at) => at === index ? next : current)) }
  const toggle = (key: string) => setCollapsed(current => {
    const next = new Set(current)
    if (!next.delete(key)) next.add(key)
    return next
  })

  const descId = field.description ? `${id}-description` : undefined
  const insertable = field.type === 'blocks' ? (field.blocks ?? []).filter(block => componentAllowed(block.slug, profile ?? 'generic')) : []
  const cards = rows.map((row, index) => {
      const blockMeta = blockOf(row)
      const rowHeading = rowLabel(row, index)
      const legendId = `${id}.${index}.legend`
      const blockDescId = blockMeta?.description ? `${id}.${index}.description` : undefined
      const rowMediaKind = field.type === 'array' && field.mediaUsageField === 'usage' ? mediaUsageKind(row.usage) : undefined
      const body = <>
        {blockMeta?.description && <p id={blockDescId} className="field-description">{blockMeta.description}</p>}
        <Fields fields={field.type === 'blocks' ? blockMeta?.fields ?? [] : field.fields ?? []} data={row} choices={choices} readOnly={readOnly} collection={collection} prefix={`${id}.${index}.`} mediaKindHint={rowMediaKind} update={next => updateRow(index, next)} />
      </>
      const actions = <div className="row-actions" role="group" aria-label={`Controles de orden y eliminación para ${rowHeading}`}>
        <button ref={setControlRef(index, 'up')} type="button" disabled={readOnly || index === 0} aria-label={`Subir ${rowHeading}`} aria-describedby={legendId} onClick={() => moveTo(index, index - 1, 'up')}>Subir {index + 1}</button>
        <button ref={setControlRef(index, 'down')} type="button" disabled={readOnly || index === rows.length - 1} aria-label={`Bajar ${rowHeading}`} aria-describedby={legendId} onClick={() => moveTo(index, index + 1, 'down')}>Bajar {index + 1}</button>
        {composition && <button ref={setControlRef(index, 'end')} type="button" disabled={readOnly || index === rows.length - 1} aria-label={`Mover al final ${rowHeading}`} aria-describedby={legendId} onClick={() => moveTo(index, rows.length - 1, 'end')}>Mover al final {index + 1}</button>}
        <button ref={setControlRef(index, 'remove')} type="button" disabled={readOnly} aria-label={`Quitar ${rowHeading}`} aria-describedby={legendId} onClick={() => removeRow(index)}>Quitar {index + 1}</button>
      </div>
      if (composition) {
        const key = rowKey(row)
        const allowed = componentAllowed(String(row.blockType ?? ''), profile ?? 'generic')
        return <SortableComponent key={`${version}-${key}`} id={key} label={rowHeading} handleRef={setControlRef(index, 'handle')}>
          {sortable => <ComponentCard ref={sortable.attach} heading={rowHeading} typeLabel={blockMeta?.label ?? String(row.blockType)}
            name={instanceName(row)} position={`${index + 1} de ${rows.length}`} origin="local" visibility={row.hidden === true ? 'hidden' : 'visible'}
            restrictions={allowed ? [] : ['El perfil de la página no admite este tipo de componente: no se puede enviar a revisión.']}
            instanceId={typeof row.instanceId === 'string' ? row.instanceId : undefined} describedBy={blockDescId} legendId={legendId}
            expanded={!collapsed.has(key)} onToggle={() => toggle(key)} actions={actions}
            handle={sortable.handle} style={sortable.style} dragging={sortable.dragging}>{body}</ComponentCard>}
        </SortableComponent>
      }
      return <fieldset key={`${version}-${index}`} tabIndex={-1} ref={setRowRef(index)} aria-describedby={blockDescId}>
        <legend id={legendId}>{rowHeading}</legend>
        {body}
        {actions}
      </fieldset>
  })
  return <fieldset aria-describedby={descId} className={composition ? 'component-list' : undefined}><legend>{title}</legend>
    {field.description && <p id={descId} className="field-description">{field.description}</p>}
    {composition && rows.length > 1 && <div className="component-list__bulk" role="group" aria-label="Mostrar u ocultar los datos de todos los componentes">
      <button type="button" onClick={() => setCollapsed(new Set())}>Expandir todos</button>
      <button type="button" onClick={() => setCollapsed(new Set(rows.map(row => rowKey(row))))}>Contraer todos</button>
    </div>}
    {composition && rows.length > 1 && <p className="field-hint" data-testid="reorder-hint">Para cambiar el orden, arrastre un componente por su asa (⠿) o use Subir, Bajar y Mover al final. El orden se guarda con el borrador y es el que muestra la web al publicar.</p>}
    {composition
      ? <SortableComponents ids={rows.map(row => rowKey(row))} disabled={readOnly}
        onPickUp={index => setAnnouncement(`${rowLabel(rows[index], index)} levantado, posición ${index + 1} de ${rows.length}. Suéltelo sobre otro componente para cambiar el orden.`)}
        onMove={(from, to) => from === to ? stays(from, 'Soltado sin cambios') : moveTo(from, to, 'handle')}
        onCancel={index => stays(index, 'Movimiento cancelado')}>{cards}</SortableComponents>
      : cards}
    {field.type === 'blocks'
      ? <ComponentInsertion ref={addRef} id={id} types={insertable} readOnly={readOnly} onAdd={type => addRow({ blockType: type }, insertable.find(block => block.slug === type)?.label ?? type)} />
      : <button ref={addRef} type="button" disabled={readOnly} onClick={() => addRow(menuKind ? { [menuKind.name]: 'page' } : {}, baseLabel)}>Añadir {baseLabel}</button>}
    <p className="sr-only" aria-live="polite">{announcement}</p>
  </fieldset>
}

export function Fields({ fields, data, update, choices, readOnly, collection, prefix = '', mediaKindHint }: {
  fields: Field[]; data: Data; update: (data: Data) => void; choices: Choices | undefined; readOnly: boolean; collection: string; prefix?: string; mediaKindHint?: MediaKind
}) {
  // Row identities and block names are Payload internals, never editorial fields;
  // instance identity, slot and anchor are composition data owned by the server
  // and PageComposition (TER-46/47). Visibility (`hidden`) stays editable.
  return <>{fields.filter(field => !['id', 'blockName', 'instanceId', 'slot', 'placement', 'anchor', 'schemaVersion'].includes(field.name)).map(field => {
    if (data.blockType === 'governed-image' && (field.name === 'image' && data.source === 'external' ||
      ['externalUrl', 'alt', 'license', 'credit'].includes(field.name) && data.source !== 'external')) return null
    if (field.settingsLinkPart === 'external' && data.linkKind !== 'external' ||
      field.settingsLinkPart === 'target' && (data.linkKind === 'external' || data.linkKind === 'group')) return null
    const value = data[field.name], id = prefix + field.name
    const set = (nextValue: unknown) => update({ ...data, [field.name]: nextValue,
      ...(field.name === 'source' && data.blockType === 'governed-image'
        ? nextValue === 'external' ? { image: null } : { externalUrl: null, alt: null, license: null, credit: null } : {}),
      ...(field.settingsLinkPart === 'kind' ? { target: null, externalUrl: null } : {}) })
    const baseLabel = fieldLabel(field, collection)
    const title = fieldTitle(field, collection)
    const descId = field.description ? `${id}-description` : undefined
    if (field.type === 'group') {
      return <fieldset key={id} aria-describedby={descId}><legend>{title}</legend>
        {field.description && <p id={descId} className="field-description">{field.description}</p>}
        <Fields fields={field.fields ?? []} data={(value as Data) ?? {}} update={set} choices={choices} readOnly={readOnly} collection={collection} prefix={id + '.'} />
      </fieldset>
    }
    if (field.type === 'array' || field.type === 'blocks') {
      const rows = Array.isArray(value) ? value as Data[] : []
      return <RepeatableField key={id} id={id} title={title} baseLabel={baseLabel} field={field} rows={rows} setRows={set} choices={choices} readOnly={readOnly} collection={collection} profile={field.name === 'sections' ? componentProfile(data) : undefined}
        composition={field.type === 'blocks' && field.name === 'sections' && collection === 'pages'} />
    }
    if (field.type === 'relationship') {
      const relations = typeof field.relationTo === 'string' ? [field.relationTo] : field.relationTo ?? []
      const types = field.settingsLinkPart === 'target'
        ? relations.filter(type => type === (data.linkKind === 'category' ? 'categories' : 'pages'))
        : relations
      const poly = Array.isArray(field.relationTo)
      const isMediaField = types.includes('media')
      const requiredMediaKind = isMediaField ? (field.mediaKind ?? mediaKindHint) : undefined
      const requireApprovedMedia = isMediaField && field.approvedMedia === true
      const encode = (item: unknown) => poly && item && typeof item === 'object' ? `${(item as Data).relationTo}:${(item as Data).value}` : `${types[0]}:${item}`
      const decode = (rawKey: string) => { const [relationTo, docId] = rawKey.split(':'); return poly ? { relationTo, value: Number(docId) } : Number(docId) }
      const selected = field.hasMany ? (Array.isArray(value) ? value.map(encode) : []) : value ? encode(value) : ''
      const available = types.flatMap(type => (choices?.[type] ?? []).flatMap(doc => {
        if (type === 'pages' && field.pageProfile && doc.pageKind !== field.pageProfile) return []
        if (type === 'media') {
          if (requiredMediaKind && doc.kind && doc.kind !== requiredMediaKind) return []
          if (requireApprovedMedia && doc.state && !['approved', 'published'].includes(doc.state)) return []
          const tags = [mediaKindShort(doc.kind), mediaStateLabel(doc.state)].filter(Boolean).join(' · ')
          const display = doc.label || doc.title || '#' + doc.id
          return [{ key: `${type}:${doc.id}`, text: `${label(type)}: ${display}${tags ? ` [${tags}]` : ''}` }]
        }
        return [{ key: `${type}:${doc.id}`, text: `${label(type)}: ${doc.label || doc.title || '#' + doc.id}` }]
      }))
      const incompatibleWarnings: string[] = []
      const selectedMediaDocs: Choice[] = []
      // Preserve selections outside the current title-search page or incompatible with a changed usage/type constraint.
      for (const selectedKey of Array.isArray(selected) ? selected : selected ? [selected] : []) {
        const [type, docId] = selectedKey.split(':')
        const match = choices?.[type]?.find(doc => String(doc.id) === docId)
        if (type === 'media' && match) selectedMediaDocs.push(match)
        if (!available.some(option => option.key === selectedKey)) {
          if (type === 'media' && match) {
            if (requiredMediaKind && match.kind && match.kind !== requiredMediaKind) {
              incompatibleWarnings.push(`El medio "${match.label || match.title}" es de tipo ${mediaKindLabel(match.kind)}; este campo requiere ${mediaKindLabel(requiredMediaKind)}.`)
            } else if (requireApprovedMedia && match.state && !['approved', 'published'].includes(match.state)) {
              incompatibleWarnings.push(`El medio "${match.label || match.title}" está ${mediaStateLabel(match.state)}; requiere estado aprobado o publicado.`)
            }
            const tags = [mediaKindShort(match.kind), mediaStateLabel(match.state), 'Incompatible'].filter(Boolean).join(' · ')
            available.push({ key: selectedKey, text: `${label(type)}: ${match.label || match.title || '#' + docId} [${tags}]` })
          } else {
            available.push({ key: selectedKey, text: label(type) + ': #' + docId })
          }
        }
      }
      const mediaMetaId = isMediaField ? `${id}-media-meta` : undefined
      const warningId = incompatibleWarnings.length ? `${id}-media-warning` : undefined
      return <div key={id} className="editorial-field">
        <label htmlFor={id}>{title}</label>
        <select id={id} multiple={field.hasMany} value={selected} aria-describedby={describedIds(descId, mediaMetaId, warningId)} onChange={event => set(field.hasMany ? Array.from(event.target.selectedOptions).map(option => decode(option.value)) : event.target.value ? decode(event.target.value) : null)}>
          {!field.hasMany && <option value="">Sin selección</option>}{available.map(option => <option key={option.key} value={option.key}>{option.text}</option>)}
        </select>
        {field.description && <p id={descId} className="field-description">{field.description}</p>}
        {isMediaField && <p id={mediaMetaId} className="field-hint">
          {requiredMediaKind ? `Tipo admitido: ${mediaKindLabel(requiredMediaKind)}.` : 'Tipo admitido: Imagen o PDF según el uso.'}
          {requireApprovedMedia ? ' Solo medios aprobados o publicados.' : ''}
          {selectedMediaDocs.map(doc => ` Seleccionado: ${doc.label || doc.title} (${mediaKindLabel(doc.kind)}${doc.state ? `, ${mediaStateLabel(doc.state)}` : ''}${doc.description ? ` — ${doc.description}` : ''}).`).join('')}
          {available.length === 0 ? ` No hay medios disponibles${requiredMediaKind ? ` de tipo ${mediaKindLabel(requiredMediaKind)}` : ''}.` : ''}
        </p>}
        {incompatibleWarnings.length > 0 && <p id={warningId} className="field-warning">{incompatibleWarnings.join(' ')}</p>}
      </div>
    }
    if (field.type === 'checkbox') {
      return <div key={id} className="editorial-field">
        <label htmlFor={id}><input id={id} type="checkbox" aria-describedby={descId} checked={value === undefined ? field.defaultValue === true : value === true} onChange={event => set(event.target.checked)} />{title}</label>
        {field.description && <p id={descId} className="field-description">{field.description}</p>}
      </div>
    }
    if (field.type === 'number') {
      return <div key={id} className="editorial-field">
        <label htmlFor={id}>{title}</label>
        <input id={id} type="number" step={field.step} min={field.min} max={field.max} aria-describedby={descId} value={typeof value === 'number' ? value : ''} onChange={event => set(event.target.value === '' ? null : event.target.valueAsNumber)} />
        {field.description && <p id={descId} className="field-description">{field.description}</p>}
      </div>
    }
    if (field.type === 'select') {
      const selectedAsset = field.name === 'usage' && data.asset !== undefined && data.asset !== null
        ? choices?.media?.find(doc => String(doc.id) === String(data.asset))
        : undefined
      const usageHint = selectedAsset?.kind && !value
        ? `El medio seleccionado es ${mediaKindLabel(selectedAsset.kind)}; seleccione ${selectedAsset.kind === 'document' ? 'Documento privado (PDF)' : 'Galería o Imagen social'}.`
        : ''
      const usageHintId = usageHint ? `${id}-usage-hint` : undefined
      return <div key={id} className="editorial-field">
        <label htmlFor={id}>{title}</label>
        <select id={id} value={String(value ?? '')} aria-describedby={describedIds(descId, usageHintId)} onChange={event => set(event.target.value || null)}>
          <option value="">Seleccionar</option>
          {field.options?.map(option => { const optKey = typeof option === 'string' ? option : option.value; return <option key={optKey} value={optKey}>{typeof option === 'string' ? optionLabels[option] ?? option : option.label}</option> })}
        </select>
        {field.description && <p id={descId} className="field-description">{field.description}</p>}
        {usageHint && <p id={usageHintId} className="field-hint">{usageHint}</p>}
      </div>
    }
    if (field.type === 'richText') {
      return <div key={id} className="editorial-field">
        <StructuredEditor id={id} title={title} value={value} update={set} choices={choices} readOnly={readOnly} />
        {field.description && <p id={descId} className="field-description">{field.description}</p>}
      </div>
    }
    if (field.type === 'textarea') {
      return <div key={id} className="editorial-field">
        <label htmlFor={id}>{title}</label>
        <textarea id={id} rows={5} aria-describedby={descId} value={String(value ?? '')} onChange={event => set(event.target.value)} />
        {field.description && <p id={descId} className="field-description">{field.description}</p>}
      </div>
    }
    return <div key={id} className="editorial-field">
      <label htmlFor={id}>{title}</label>
      <input id={id} type={field.type === 'date' ? 'date' : 'text'} aria-describedby={descId} value={field.type === 'date' ? String(value ?? '').slice(0, 10) : String(value ?? '')} onChange={event => set(event.target.value || null)} />
      {field.description && <p id={descId} className="field-description">{field.description}</p>}
    </div>
  })}</>
}
