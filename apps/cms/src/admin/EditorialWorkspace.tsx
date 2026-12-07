'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'

import { StructuredEditor } from './StructuredEditor'
import { DraftDiagnosticsPanel } from './DraftDiagnostics'
import { PageComposition } from './templates/PageComposition'
import { ProfileSection, type PanelProfile } from './ProfileSection'
import { snapshot } from './draftState'
import { editorialHref, editorialModuleModels, parseEditorialLocation, type EditorialLocation, type EditorialModule } from './navigation/editorialUrl'
import { useRecordTitle } from './navigation/NavigationProvider'
import { UnsavedChangesDialog } from './navigation/UnsavedChangesDialog'
import { useUnsavedChangesGuard } from './navigation/useUnsavedChangesGuard'
import { componentAllowed, componentProfile } from '../../../../packages/contracts/components-v1'
import { pageProfiles } from '../collections/content/fields'
import { editorialModelCapability, pageCapabilities, type SiteCapability } from '../access/capabilities'

type Data = Record<string, unknown>
type MediaKind = 'image' | 'document'
type Choice = { id: number; title: string; label?: string; description?: string; kind?: MediaKind; state?: string; pageKind?: string }
type BlockMeta = { slug: string; label: string; description?: string; fields: Field[] }
type Field = {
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
type Site = { site_id: string; name: string; roleNames: string[]; capabilities: SiteCapability[]; status: string }
type Resource = { document_id: string; version_id: string; state: string; published_pathname?: string; direct_allowed?: boolean }
type Selection = { siteId: string; collection: string; id: string; page: number }
/** ADR-007 §2.1: the editorial modules shown by the navigation. The URL contract
 * and the models of each module live in `navigation/editorialUrl.ts` (TER-43). */
const modules: Record<EditorialModule, { title: string; eyebrow: string; models: readonly string[] }> = {
  paginas: { title: 'Páginas', eyebrow: 'CONTENIDO / PÁGINAS', models: editorialModuleModels.paginas },
  categorias: { title: 'Categorías', eyebrow: 'CONTENIDO / CATEGORÍAS Y ETIQUETAS', models: editorialModuleModels.categorias },
  heredado: { title: 'Contenido heredado', eyebrow: 'CONFIGURACIÓN / CONTENIDO HEREDADO', models: editorialModuleModels.heredado },
  ajustes: { title: 'Ajustes del sitio', eyebrow: 'CONFIGURACIÓN / SITIO ACTIVO', models: editorialModuleModels.ajustes },
}
type ActiveSite = { active: string | null; sites: { siteId: string; name: string }[] }
const key = (value: Selection) => [value.siteId, value.collection, value.id, value.page].join('|')
const query = (value: Selection) => new URLSearchParams({ ...(value.siteId ? { siteId: value.siteId, collection: value.collection } : {}), page: String(value.page), ...(value.id ? { id: value.id } : {}) })

type Workspace = { sites: Site[]; models?: { slug: string; label: string }[]; fields?: Field[]; documents?: Data[]; totalPages?: number; resources?: Resource[]; choices?: Record<string, Choice[]>; history?: Data[]; routes?: Data[]; inbound?: Data[]; migration?: { legacy_collection: string; legacy_id: string; legacy_state: string; legacy_version: string; provenance: Data } | null; templateAuthority?: boolean
  profiles?: PanelProfile<Field>[]; categoryProfiles?: Record<string, string> }
/** Profile fields of Páginas are edited in ProfileSection, not as generic fields. */
const profileFieldNames = ['pageKind', 'profileDefinition', 'profileVersion', 'profileData']
const labels: Record<string, string> = { slug: 'Slug', sortOrder: 'Orden editorial', image: 'Imagen', media: 'Medios', category: 'Categoría', tag: 'Etiqueta', item: 'Elemento', 'site-settings': 'Ajustes del sitio', tagline: 'Lema', contactName: 'Nombre de contacto', contactEmail: 'Correo de contacto', contactPhone: 'Teléfono de contacto', mainNavigation: 'Navegación principal', footerNavigation: 'Navegación del pie', seoTitle: 'Título SEO', seoDescription: 'Descripción SEO', title: 'Título', summary: 'Resumen', body: 'Contenido', pathname: 'Ruta propuesta', routeChange: 'Cambio de URL publicada', reason: 'Motivo', decision: 'Decisión', note: 'Impacto y plan de enlaces', seo: 'SEO', description: 'Descripción', indexIntent: 'Intención de indexación', reviewAt: 'Próxima revisión', productIdentity: 'Identidad de producto', durationDays: 'Duración (días)', itinerary: 'Itinerario', stage: 'Etapa', inclusions: 'Inclusiones', exclusions: 'Exclusiones', difficulty: 'Dificultad', faq: 'Preguntas frecuentes', question: 'Pregunta', answer: 'Respuesta', parent: 'Término superior', categories: 'Categorías', tags: 'Etiquetas', geographicDescription: 'Información geográfica', activityIdentity: 'Identidad de actividad', tours: 'Tours', destinations: 'Destinos', experiences: 'Experiencias', articles: 'Artículos', pages: 'Páginas', contextualLinks: 'Enlaces contextuales', target: 'Contenido relacionado', highlights: 'Destacados (orden editorial)', caption: 'Leyenda', primaryTopic: 'Tema principal', searchIntent: 'Intención de búsqueda', authorName: 'Autor', editorialKind: 'Tipo editorial', sources: 'Fuentes', pageKind: 'Tipo de página', sections: 'Bloques aprobados', items: 'Selección de contenido', heading: 'Encabezado', mediaReferences: 'Referencias de medios (TER-11)', assetReference: 'Referencia de activo', rightsEvidence: 'Evidencia de autorización', alt: 'Texto alternativo', usage: 'Uso', commercialReference: 'Referencia comercial', verificationEvidence: 'Evidencia verificada', label: 'Etiqueta', market: 'Mercado' }
const label = (key: string) => labels[key] ?? key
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

function RepeatableField({ id, title, baseLabel, field, rows, setRows, choices, readOnly, collection, profile }: {
  id: string; title: string; baseLabel: string; field: Field; rows: Data[]; setRows: (next: Data[]) => void; choices: Workspace['choices']; readOnly: boolean; collection: string; profile?: string
}) {
  // Bump version only on row reorder/removal so nested Lexical editors re-initialize cleanly without losing focus while typing.
  const [version, setVersion] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const pendingFocus = useRef<{ index: number; control: 'up' | 'down' | 'remove' | 'add' | 'row' } | null>(null)
  const controlRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map())
  const rowRefs = useRef<Map<number, HTMLFieldSetElement>>(new Map())
  const addRef = useRef<HTMLButtonElement | null>(null)
  const setControlRef = (index: number, control: 'up' | 'down' | 'remove') => (node: HTMLButtonElement | null) => {
    const refKey = `${index}:${control}`
    if (node) controlRefs.current.set(refKey, node)
    else controlRefs.current.delete(refKey)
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
      rowRefs.current.get(target.index)?.focus()
      return
    }
    const candidates: ('up' | 'down' | 'remove')[] = target.control === 'up'
      ? ['up', 'down', 'remove']
      : target.control === 'down'
        ? ['down', 'up', 'remove']
        : ['remove', 'up', 'down']
    for (const control of candidates) {
      const button = controlRefs.current.get(`${target.index}:${control}`)
      if (button && !button.disabled) { button.focus(); break }
    }
  }, [version, rows.length])

  const rowLabel = (row: Data, index: number) => {
    const blockMeta = field.type === 'blocks' ? field.blocks?.find(block => block.slug === row.blockType) : undefined
    return blockMeta ? `${index + 1} ${blockMeta.label}` : `${index + 1} · ${baseLabel}`
  }

  const moveRow = (index: number, direction: -1 | 1) => {
    if (readOnly) return
    const target = index + direction
    if (target < 0 || target >= rows.length) return
    const next = [...rows]
    ;[next[index], next[target]] = [next[target], next[index]]
    pendingFocus.current = { index: target, control: direction === -1 ? 'up' : 'down' }
    setVersion(previous => previous + 1)
    setAnnouncement(`${rowLabel(rows[index], index)} movido a la posición ${target + 1} de ${rows.length}.`)
    setRows(next)
  }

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

  const descId = field.description ? `${id}-description` : undefined
  return <fieldset aria-describedby={descId}><legend>{title}</legend>
    {field.description && <p id={descId} className="field-description">{field.description}</p>}
    {rows.map((row, index) => {
      const blockMeta = field.type === 'blocks' ? field.blocks?.find(block => block.slug === row.blockType) : undefined
      const rowHeading = rowLabel(row, index)
      const legendId = `${id}.${index}.legend`
      const blockDescId = blockMeta?.description ? `${id}.${index}.description` : undefined
      const rowMediaKind = field.type === 'array' && field.mediaUsageField === 'usage' ? mediaUsageKind(row.usage) : undefined
      return <fieldset key={`${version}-${index}`} tabIndex={-1} ref={node => {
        if (node) rowRefs.current.set(index, node)
        else rowRefs.current.delete(index)
      }} aria-describedby={blockDescId}>
        <legend id={legendId}>{rowHeading}</legend>
        {blockMeta?.description && <p id={blockDescId} className="field-description">{blockMeta.description}</p>}
        <Fields fields={field.type === 'blocks' ? blockMeta?.fields ?? [] : field.fields ?? []} data={row} choices={choices} readOnly={readOnly} collection={collection} prefix={`${id}.${index}.`} mediaKindHint={rowMediaKind} update={next => setRows(rows.map((current, at) => at === index ? next : current))} />
        <div className="row-actions" role="group" aria-label={`Controles de orden y eliminación para ${rowHeading}`}>
          <button ref={setControlRef(index, 'up')} type="button" disabled={readOnly || index === 0} aria-label={`Subir ${rowHeading}`} aria-describedby={legendId} onClick={() => moveRow(index, -1)}>Subir {index + 1}</button>
          <button ref={setControlRef(index, 'down')} type="button" disabled={readOnly || index === rows.length - 1} aria-label={`Bajar ${rowHeading}`} aria-describedby={legendId} onClick={() => moveRow(index, 1)}>Bajar {index + 1}</button>
          <button ref={setControlRef(index, 'remove')} type="button" disabled={readOnly} aria-label={`Quitar ${rowHeading}`} aria-describedby={legendId} onClick={() => removeRow(index)}>Quitar {index + 1}</button>
        </div>
      </fieldset>
    })}
    {field.type === 'blocks' ? <>
      <div className="block-actions">{field.blocks?.filter(block => componentAllowed(block.slug, profile ?? 'generic')).map((block, at) => <button key={block.slug} ref={at === 0 ? addRef : undefined} type="button" disabled={readOnly} aria-describedby={block.description ? `${id}.block-${block.slug}-desc` : undefined} onClick={() => addRow({ blockType: block.slug }, block.label)}>Añadir {block.label}</button>)}</div>
      {field.blocks?.some(block => block.description) && <div className="block-descriptions">{field.blocks.filter(block => block.description).map(block => <p key={block.slug} id={`${id}.block-${block.slug}-desc`} className="field-description">{block.label}: {block.description}</p>)}</div>}
    </> : <button ref={addRef} type="button" disabled={readOnly} onClick={() => addRow(menuKind ? { [menuKind.name]: 'page' } : {}, baseLabel)}>Añadir {baseLabel}</button>}
    <p className="sr-only" aria-live="polite">{announcement}</p>
  </fieldset>
}

function Fields({ fields, data, update, choices, readOnly, collection, prefix = '', mediaKindHint }: {
  fields: Field[]; data: Data; update: (data: Data) => void; choices: Workspace['choices']; readOnly: boolean; collection: string; prefix?: string; mediaKindHint?: MediaKind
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
      return <RepeatableField key={id} id={id} title={title} baseLabel={baseLabel} field={field} rows={rows} setRows={set} choices={choices} readOnly={readOnly} collection={collection} profile={field.name === 'sections' ? componentProfile(data) : undefined} />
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

async function request(url: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(url, { signal, credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  const data = await response.json()
  if (!response.ok) throw new Error(data.errors?.[0]?.message ?? 'No se pudo completar la operación.')
  return data
}

export function EditorialWorkspace() {
  // TER-43: the URL is the source of the navigable state (module, collection,
  // record, creation view, page and list filters); the active site is not.
  const params = useSearchParams()
  const location = useMemo(() => parseEditorialLocation(new URLSearchParams(params.toString())), [params])
  const moduleKey = location.modulo
  const editorialModule = modules[moduleKey]
  const urlCollection = location.coleccion ?? editorialModule.models[0], urlId = location.id ?? '', urlPage = location.pagina
  const locationRef = useRef<EditorialLocation>(location)
  useEffect(() => { locationRef.current = location }, [location])
  const [workspace, setWorkspace] = useState<Workspace>({ sites: [] })
  const [selected, setSelected] = useState<Selection>({ siteId: '', collection: urlCollection, id: urlId, page: urlPage })
  const [activeSite, setActiveSite] = useState<ActiveSite | null>(null)
  const { siteId, collection, id, page } = selected
  const [content, setContent] = useState<Data>({}), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false)
  const [pathCheck, setPathCheck] = useState(''), [choiceQuery, setChoiceQuery] = useState('')
  const [section, setSection] = useState<'content' | 'seo' | 'publication'>('content')
  const [saved, setSaved] = useState(snapshot({})), [loadedKey, setLoadedKey] = useState('')
  const [generation, setGeneration] = useState(0)
  const [pending, setPending] = useState<null | (() => void)>(null)
  const operation = useRef(false), sequence = useRef(0), choiceSequence = useRef(0)
  const selectionRef = useRef(selected)
  const acknowledged = useRef<{ selection: Selection; version: string } | null>(null)
  const local = useRef<Data>({}), baseline = useRef(snapshot({}))
  const desiredKey = key(selected), dirty = snapshot(content) !== saved, loading = loadedKey !== desiredKey
  const resource = workspace.resources?.find(row => row.document_id === id)
  const site = workspace.sites.find(site => site.site_id === siteId)
  const modelCapability = editorialModelCapability(collection)
  const can = (action: keyof typeof pageCapabilities) => {
    if (!site || site.status === 'archived') return false
    // Settings are authored with settings.manage only; page capabilities never edit them.
    if (collection === 'site-settings' && ['create', 'edit', 'submit', 'return'].includes(action)) return site.capabilities.includes('settings.manage')
    return site.capabilities.includes(pageCapabilities[action]) ||
      action !== 'publish-direct' && Boolean(modelCapability) && site.capabilities.includes(modelCapability as SiteCapability)
  }
  // A record of another site or without access is never edited as if it were new.
  const missing = Boolean(id) && !loading && Boolean(siteId) && !workspace.documents?.some(doc => String(doc.id) === id)
  const editor = can(id ? 'edit' : 'create') && !missing
  const savedTitle = workspace.documents?.find(doc => String(doc.id) === id)?.title
  useRecordTitle(!loading && typeof savedTitle === 'string' ? savedTitle : null)
  const updateContent = (next: Data) => { local.current = next; setContent(next) }
  const apply = useCallback((next: Workspace, value: Selection) => {
    const doc = next.documents?.find(doc => String(doc.id) === value.id)
    const data = doc ? Object.fromEntries((next.fields ?? []).map(field => [field.name, doc[field.name]])) : {}
    local.current = data; baseline.current = snapshot(data)
    setWorkspace(next); setContent(data); setSaved(snapshot(data)); setLoadedKey(key(value)); setGeneration(previous => previous + 1)
  }, [])
  /** Canonical editorial URL of a selection; filters and settings section are kept. */
  const hrefFor = useCallback((value: Selection, vista: 'nuevo' | null) => editorialHref({ ...locationRef.current,
    coleccion: value.collection !== modules[locationRef.current.modulo].models[0] ? value.collection : null,
    id: value.id || null, vista: value.id ? null : vista, pagina: value.page }), [])
  const navigate = useCallback((next: Selection, url?: { vista: 'nuevo' | null; replace?: boolean }) => {
    if (next.siteId !== selectionRef.current.siteId) {
      setWorkspace(previous => ({ sites: previous.sites, models: previous.models }))
      local.current = {}; baseline.current = snapshot({})
      setContent({}); setSaved(snapshot({})); setChoiceQuery('')
    }
    sequence.current++; choiceSequence.current++; selectionRef.current = next; acknowledged.current = null; setSelected(next); setNotice(''); setPathCheck('')
    // Native history entries keep the router in sync without a server render.
    if (url) window.history[url.replace ? 'replaceState' : 'pushState'](null, '', hrefFor(next, url.vista))
  }, [hrefFor])
  const guard = useUnsavedChangesGuard({
    isDirty: () => snapshot(local.current) !== baseline.current,
    isBusy: () => operation.current,
    onBlocked: proceed => setPending(() => proceed),
  })
  const protect = guard.request
  useEffect(() => {
    // Back/forward and links reach this point only after the unsaved-changes guard.
    const current = selectionRef.current
    if (current.collection === urlCollection && current.id === urlId && current.page === urlPage) return
    navigate({ ...current, collection: urlCollection, id: urlId, page: urlPage })
  }, [urlCollection, urlId, urlPage, navigate])
  useEffect(() => {
    if (loadedKey === desiredKey) return
    const controller = new AbortController(), token = ++sequence.current
    request('/api/editorial/workspace?' + query(selected), undefined, controller.signal).then(next => {
      if (token === sequence.current) { apply(next, selected); setError('') }
    }).catch(error => { if (!controller.signal.aborted && token === sequence.current) setError(error.message) })
    return () => { controller.abort() }
  }, [selected, loadedKey, desiredKey, apply])
  useEffect(() => {
    const controller = new AbortController()
    request('/api/editorial/active-site', undefined, controller.signal).then((result: ActiveSite) => {
      setActiveSite(result)
      // The record in the URL is kept: a reload reopens it on the active site.
      if (result.active && result.active !== selectionRef.current.siteId) navigate({ ...selectionRef.current, siteId: result.active })
    }).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => { controller.abort() }
  }, [navigate])
  useEffect(() => {
    if (!siteId || !content.pathname) return
    let active = true
    const timer = setTimeout(() => {
      request('/api/editorial/workspace?' + new URLSearchParams({ siteId, pathname: String(content.pathname) })).then(result => {
        if (active) setPathCheck(result.error ?? (result.owner && (result.owner.document_id !== id || result.owner.collection !== collection) ? `En uso por ${label(result.owner.collection)} #${result.owner.document_id}` : `Ruta disponible: ${result.pathname}`))
      }).catch(error => { if (active) setPathCheck(error.message) })
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [siteId, content.pathname, id, collection])
  const run = async (action: string): Promise<boolean> => {
    if (operation.current || loading) return false
    operation.current = true; setBusy(true); setError(''); setNotice('')
    const token = ++sequence.current
    try {
      const current: ActiveSite = await request('/api/editorial/active-site')
      if (current.active !== siteId) {
        const name = current.sites.find(entry => entry.siteId === current.active)?.name ?? 'otro sitio'
        throw new Error(`El sitio activo cambió a «${name}» en otra pestaña o ventana; no se ha guardado nada en ningún sitio. Vuelva a seleccionar el sitio de este formulario en la cabecera para continuar.`)
      }
      const ack = acknowledged.current
      const effectiveAction = action === 'create' && ack ? 'edit' : action
      const result = await request(`/api/${collection}/editorial`, { action: effectiveAction, ...(effectiveAction === 'create' ? { siteId, content: local.current } : { id: ack?.selection.id ?? id, expectedVersion: ack?.version ?? resource?.version_id, ...(effectiveAction === 'edit' ? { content: local.current } : {}) }) })
      // Retain acknowledged identity/version even if the following read fails.
      const nextSelection = { ...selected, id: String(result.id), page: 1 }
      acknowledged.current = { selection: nextSelection, version: result.version }
      const next = await request('/api/editorial/workspace?' + query(nextSelection))
      if (token !== sequence.current) return false
      apply(next, nextSelection); selectionRef.current = nextSelection; acknowledged.current = null; setSelected(nextSelection)
      // A created draft gets its record address; the creation view is not kept in history.
      window.history.replaceState(null, '', hrefFor(nextSelection, null))
      setNotice(`Operación completada: ${result.state}. Versión ${result.version}.`)
      return true
    } catch (error) { setError((error as Error).message + ' Sus cambios permanecen en el formulario. Puede reintentar o recargar deliberadamente la versión guardada.'); return false }
    finally { operation.current = false; setBusy(false) }
  }
  const searchChoices = async () => {
    const token = ++choiceSequence.current, context = sequence.current
    try {
      const result = await request('/api/editorial/workspace?' + new URLSearchParams({ siteId, collection, mode: 'choices', q: choiceQuery }))
      if (token !== choiceSequence.current || context !== sequence.current) return
      setWorkspace(previous => ({ ...previous, choices: Object.fromEntries(Object.entries(result.choices as NonNullable<Workspace['choices']>).map(([type, docs]) => [type,
        [...new Map([...(previous.choices?.[type] ?? []), ...docs].map(doc => [doc.id, doc])).values()]])) }))
      setNotice('Selecciones relacionadas actualizadas. El formulario conserva sus cambios.')
    } catch (error) { if (token === choiceSequence.current && context === sequence.current) setError((error as Error).message) }
  }
  const reload = async () => {
    if (operation.current) return
    operation.current = true; setBusy(true)
    const token = ++sequence.current
    try { const value = acknowledged.current?.selection ?? selectionRef.current
      const next = await request('/api/editorial/workspace?' + query(value)); if (token === sequence.current) { apply(next, value); selectionRef.current = value; acknowledged.current = null; setSelected(value); setError('') } }
    catch (error) { if (token === sequence.current) setError((error as Error).message) }
    finally { operation.current = false; setBusy(false) }
  }
  const allFields = workspace.fields ?? []
  const isRelation = (field: Field) => field.type === 'relationship' || ['contextualLinks', 'highlights', 'mediaReferences'].includes(field.name)
  const derivedRoute = collection === 'pages'
  const isSeo = (field: Field) => ['seo', 'routeChange'].includes(field.name) ||
    collection === 'site-settings' && ['seoTitle', 'seoDescription', 'indexIntent'].includes(field.name)
  const composed = collection === 'pages'
  const mainFields = allFields.filter(field => !isSeo(field) && !isRelation(field) && !(derivedRoute && field.name === 'pathname') &&
    !(composed && (field.name === 'sections' || field.name === 'template' || profileFieldNames.includes(field.name))))
  const sectionsField = composed ? allFields.find(field => field.name === 'sections') : undefined
  // Contenido heredado also holds registered extensions that no other module owns.
  const owned = Object.entries(modules).filter(([name]) => name !== 'heredado').flatMap(([, entry]) => entry.models)
  const moduleModels = (workspace.models ?? []).filter(model => moduleKey === 'heredado' ? !owned.includes(model.slug) : editorialModule.models.includes(model.slug))
  const siteName = activeSite?.sites.find(entry => entry.siteId === siteId)?.name ?? siteId
  const seoFields = allFields.filter(isSeo)
  const relationFields = allFields.filter(field => isRelation(field) && !(derivedRoute && field.name === 'primaryCategory') && !(composed && field.name === 'template'))
  const categoryField = derivedRoute ? allFields.filter(field => field.name === 'primaryCategory') : []
  const stateLabels: Record<string, string> = { draft: 'Borrador', 'in-review': 'En revisión', approved: 'Aprobado', rejected: 'Rechazado', published: 'Publicado' }
  const siteStates: Record<string, string> = { draft: 'borrador', active: 'activo', archived: 'archivado' }
  const stateLabel = resource ? stateLabels[resource.state] ?? resource.state : 'Nuevo'

  return <main className="editorial-workspace" data-testid="editorial-workspace" data-ready={String(!loading)}
    data-site-id={siteId} data-document-id={id} data-collection={collection}>
    <header className="editorial-header">
      <div><p className="editorial-eyebrow">{editorialModule.eyebrow}</p><h1>{editorialModule.title}</h1><p>{siteId ? `Sitio activo: ${siteName}. ` : ''}Una pieza, una ruta canónica por sitio.</p></div>
      <div className="editorial-header-actions">
        {siteId && <button type="button" className="editorial-button" disabled={busy} onClick={() => protect(() => void reload())}>Recargar versión guardada</button>}
        {siteId && <button type="submit" form="editorial-form" className="editorial-button editorial-button--primary" disabled={!editor || busy || loading}>Guardar borrador</button>}
      </div>
    </header>
    <div className="editorial-status" aria-label="Estado del documento">
      <span className="status-pill"><i /> Estado: {stateLabel}</span>
      <span className="status-pill">Versión: {resource?.version_id ?? 'sin guardar'}</span>
      {allFields.some(field => field.name === 'pathname') && <span className="status-pill">Ruta publicada: {resource?.published_pathname ?? 'ninguna'}</span>}
      {dirty && <span className="status-pill status-pill--dirty">Cambios sin guardar</span>}
    </div>
    {error && <p className="editorial-message editorial-message--error" role="alert">{error}</p>}
    {notice && <p className="editorial-message" role="status">{notice}</p>}
      {workspace.migration && <p className="editorial-message" data-testid="migration-provenance">
        Procedencia: {workspace.migration.legacy_collection} #{workspace.migration.legacy_id}, versión {workspace.migration.legacy_version},
        estado anterior {workspace.migration.legacy_state}. {String(workspace.migration.provenance.reason ?? 'Consulte la evidencia histórica conservada.')}
      </p>}
    {loading && <p className="editorial-muted" role="status">Cargando la versión del servidor…</p>}
    {missing && <p className="editorial-message editorial-message--error" role="alert" data-testid="editorial-missing">El registro solicitado no existe en el sitio activo o su cuenta no tiene acceso a él. Vuelva al listado para continuar.</p>}
    <nav className="editorial-tabs" aria-label="Secciones editoriales">
      {([['content', 'Contenido'], ['seo', 'SEO y relaciones'], ['publication', 'Publicación']] as const).map(([value, name]) =>
        <button key={value} type="button" aria-pressed={section === value} disabled={!siteId} onClick={() => setSection(value)}>{name}</button>)}
    </nav>
    <div className="editorial-layout">
      <div className="editorial-main">
        {!siteId ? <section className="editorial-card editorial-welcome"><span className="editorial-welcome-icon">✦</span><h2>Seleccione el sitio activo</h2><p>Elija en la cabecera, junto a su perfil, el sitio en el que desea crear, revisar o publicar contenido.</p></section> : <>
          <form id="editorial-form" onSubmit={event => { event.preventDefault(); void run(id ? 'edit' : 'create') }}>
              <section className="editorial-card" hidden={section !== 'content'}><h2>Contenido de la versión</h2><p className="editorial-card-description">Escriba y organice la información principal de esta pieza.</p>
                <fieldset className="editorial-form-fields" disabled={!editor || busy || loading}><Fields key={`content-${generation}`} fields={mainFields} data={content} update={updateContent} choices={workspace.choices} readOnly={!editor || busy || loading} collection={collection} /></fieldset>
                {categoryField.length > 0 && <fieldset className="editorial-form-fields" disabled={!editor || busy || loading}><Fields key={`category-${generation}`} fields={categoryField} data={content} update={updateContent} choices={workspace.choices} readOnly={!editor || busy || loading} collection={collection} /></fieldset>}
                {composed && workspace.profiles && <fieldset className="editorial-form-fields" disabled={!editor || busy || loading}>
                  <ProfileSection key={`profile-${generation}`} profiles={workspace.profiles} data={content} update={updateContent} readOnly={!editor || busy || loading}
                    categoryProfiles={workspace.categoryProfiles}
                    renderFields={(fields, value, update) => <Fields fields={fields} data={value} update={update} choices={workspace.choices} readOnly={!editor || busy || loading} collection={collection} prefix="profileData." />} />
                </fieldset>}
                {sectionsField && <fieldset className="editorial-form-fields" disabled={!editor || busy || loading}>
                  <PageComposition key={`composition-${generation}`} data={content} update={updateContent} blocks={(sectionsField.blocks ?? []) as never} readOnly={!editor || busy || loading}
                    siteId={siteId} pageId={id} templateAuthority={workspace.templateAuthority === true}
                    renderFields={(fields, row, update, prefix) => <Fields fields={fields as Field[]} data={row} update={update} choices={workspace.choices} readOnly={!editor || busy || loading} collection={collection} prefix={prefix} />}
                    renderFree={() => <Fields fields={[sectionsField]} data={content} update={updateContent} choices={workspace.choices} readOnly={!editor || busy || loading} collection={collection} />} />
                </fieldset>}
                {derivedRoute
                  ? <p className="editorial-hint" role="status" data-testid="derived-route">Ruta: <strong>{content.pathname ? String(content.pathname) : 'se generará al guardar'}</strong>. Se deriva de la categoría principal y del slug; no se edita manualmente.</p>
                  : allFields.some(field => field.name === 'pathname') && <p className="editorial-hint" role="status">{content.pathname ? pathCheck : 'Introduzca una ruta relativa; el dominio está pendiente de aprobación.'}</p>}
              </section>
              <div hidden={section !== 'seo'}>
                <section className="editorial-card"><h2>SEO y ruta</h2><p className="editorial-card-description">Defina cómo se describe y encuentra este contenido.</p>
                  <fieldset className="editorial-form-fields" disabled={!editor || busy || loading}><Fields key={`seo-${generation}`} fields={seoFields} data={content} update={updateContent} choices={workspace.choices} readOnly={!editor || busy || loading} collection={collection} /></fieldset>
                </section>
                <section className="editorial-card"><h2>Relaciones</h2><p className="editorial-card-description">Vincule contenido existente de este mismo sitio.</p>
                  <label htmlFor="editorial-choices">Buscar relaciones por título</label><input id="editorial-choices" value={choiceQuery} onChange={event => setChoiceQuery(event.target.value)} />
                  <button type="button" className="editorial-button" onClick={() => void searchChoices()}>Buscar contenidos relacionados</button>
                  <fieldset className="editorial-form-fields" disabled={!editor || busy || loading}><Fields key={`relations-${generation}`} fields={relationFields} data={content} update={updateContent} choices={workspace.choices} readOnly={!editor || busy || loading} collection={collection} /></fieldset>
                </section>
              </div>
          </form>
          {collection === 'pages' && resource && <div hidden={section !== 'content'}><DraftDiagnosticsPanel key={`${siteId}:${id}:${resource.version_id}`} siteId={siteId} id={id} version={resource.version_id} editorialState={resource.state} dirty={dirty} /></div>}
          <section className="editorial-card editorial-publication" hidden={section !== 'publication'}>
            <p className="editorial-eyebrow">FLUJO EDITORIAL</p><h2>Revisión y publicación</h2>
            <p className="editorial-card-description">En el flujo supervisado, una persona distinta del autor revisa la versión antes de su publicación.</p>
            <div className="publication-state"><span className="publication-state__dot" /><div><strong>{stateLabel}</strong><p>Versión {resource?.version_id ?? 'sin guardar'} · {resource?.published_pathname ? `Ruta publicada: ${resource.published_pathname}` : 'Aún no hay una ruta publicada'}</p></div></div>
            {dirty && <p className="editorial-hint">Guarde los cambios para realizar una acción editorial.</p>}
            {!resource && <p className="editorial-hint">Guarde el borrador para iniciar el flujo de revisión.</p>}
            {resource && !dirty && !loading && <div className="editorial-actions" aria-label="Acciones editoriales">
              {can('submit') && ['draft', 'rejected'].includes(resource.state) && <button className="editorial-button editorial-button--primary" disabled={busy} onClick={() => void run('submit')}>Enviar a revisión</button>}
              {can('return') && ['in-review', 'approved', 'rejected'].includes(resource.state) && <button className="editorial-button" disabled={busy} onClick={() => void run('return')}>Devolver a borrador</button>}
              {can('approve') && resource.state === 'in-review' && <button className="editorial-button editorial-button--primary" disabled={busy} onClick={() => void run('approve')}>Aprobar versión</button>}
              {can('reject') && resource.state === 'in-review' && <button className="editorial-button" disabled={busy} onClick={() => void run('reject')}>Rechazar versión</button>}
              {can('publish') && site?.status === 'active' && resource.state === 'approved' && <button className="editorial-button editorial-button--primary" disabled={busy} onClick={() => void run('publish')}>Publicar versión aprobada</button>}
              {can('publish-direct') && site?.status === 'active' && resource.direct_allowed && ['draft', 'rejected'].includes(resource.state) &&
                <button className="editorial-button" disabled={busy} onClick={() => void run('publish-direct')}>Publicar directamente</button>}
            </div>}
          </section>
        </>}
      </div>
      <aside className="editorial-aside">
        <section className="editorial-card editorial-document"><h2>Documento</h2>
          <p className="editorial-active-site"><span>Sitio activo</span><strong>{siteId ? `${siteName}${site ? ` (${siteStates[site.status] ?? site.status})` : ''}` : 'Ninguno'}</strong><small>Se cambia desde el selector de la cabecera.</small></p>
          {!loading && !workspace.sites.length && <p className="editorial-hint">No tiene permisos editoriales vigentes en ningún sitio.</p>}
          {siteId && <>
            {moduleModels.length > 1 && <><label htmlFor="editorial-type">Tipo de contenido</label><select id="editorial-type" disabled={busy} value={collection} onChange={event => { const value = event.target.value; protect(() => navigate({ ...selected, collection: value, id: '', page: 1 }, { vista: null })) }}>{moduleModels.map(model => <option key={model.slug} value={model.slug}>{labels[model.slug] ?? model.label}</option>)}</select></>}
            <label htmlFor="editorial-document">Documento</label><select id="editorial-document" disabled={busy} value={id} onChange={event => { const value = event.target.value; protect(() => navigate({ ...selected, id: value }, { vista: value ? null : 'nuevo' })) }}><option value="">Nuevo borrador</option>{workspace.documents?.map(doc => <option key={String(doc.id)} value={String(doc.id)}>{String(doc.title || '#' + doc.id)}</option>)}</select>
            {(workspace.totalPages ?? 1) > 1 && <div className="editorial-pagination"><button type="button" disabled={page <= 1 || busy} onClick={() => protect(() => navigate({ ...selected, id: '', page: page - 1 }, { vista: null }))}>Anterior</button><span>Página {page}</span><button type="button" disabled={page >= (workspace.totalPages ?? 1) || busy} onClick={() => protect(() => navigate({ ...selected, id: '', page: page + 1 }, { vista: null }))}>Siguiente</button></div>}
            <dl className="document-meta"><div><dt>Estado</dt><dd>{stateLabel}</dd></div><div><dt>Versión</dt><dd>{resource?.version_id ?? 'Sin guardar'}</dd></div><div><dt>Ruta publicada</dt><dd>{resource?.published_pathname ?? 'Ninguna'}</dd></div><div><dt>Roles</dt><dd>{site?.roleNames.join(', ')}</dd></div></dl>
          </>}
        </section>
        {siteId && <div className="editorial-card editorial-activity">
          <details><summary>Enlaces potencialmente afectados <span>{workspace.inbound?.length ?? 0}</span></summary><ul>{workspace.inbound?.map((link, at) => <li key={at}>{String(link.collection)} #{String(link.document_id)} · {String(link.slot)} · {String(link.field_path)}</li>)}</ul></details>
          <details><summary>Historial de decisiones y rutas</summary><ul>{workspace.history?.map((event, at) => <li key={at}>{String(event.occurred_at)}: {event.publication_mode === 'direct' ? 'Publicación directa' : event.publication_mode === 'reviewed' ? 'Publicación revisada' : String(event.action)} · usuario #{String(event.actor_id)} · versión {String(event.version_id)}{event.next_slug ? ` · Slug: ${event.previous_slug ?? '—'} → ${event.next_slug}` : ''}</li>)}</ul><ul>{workspace.routes?.map((event, at) => <li key={at}>{String(event.occurred_at)}: {String(event.old_pathname ?? 'nueva')} → {String(event.pathname)}{event.content_hash ? ` · SHA-256 ${event.content_hash}` : ''} · {String(event.decision ?? '')} · {String(event.reason ?? '')} · {String(event.note ?? '')}</li>)}</ul></details>
        </div>}
      </aside>
    </div>
    <UnsavedChangesDialog open={pending !== null} busy={busy} saveDisabled={!editor || loading} onStay={() => setPending(null)}
      onSave={async () => { const next = pending; if (await run(id ? 'edit' : 'create')) { setPending(null); next?.() } }}
      onDiscard={() => { const next = pending; setPending(null); next?.() }} />
  </main>
}
