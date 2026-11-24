'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'

import { StructuredEditor } from './StructuredEditor'
import { snapshot } from './draftState'

type Data = Record<string, unknown>
type Field = { name: string; type: string; defaultValue?: boolean; step?: 1 | 'any'; min?: number; max?: number; required?: boolean; fields?: Field[]; blocks?: { slug: string; label: string; fields: Field[] }[]; options?: (string | { label: string; value: string })[]; relationTo?: string | string[]; hasMany?: boolean }
type Site = { site_id: string; name: string; roles: string[]; status: string }
type Resource = { document_id: string; version_id: string; state: string; published_pathname?: string }
type Selection = { siteId: string; collection: string; id: string; page: number }
const key = (value: Selection) => [value.siteId, value.collection, value.id, value.page].join('|')
const query = (value: Selection) => new URLSearchParams({ ...(value.siteId ? { siteId: value.siteId, collection: value.collection } : {}), page: String(value.page), ...(value.id ? { id: value.id } : {}) })

type Workspace = { sites: Site[]; models?: { slug: string; label: string }[]; fields?: Field[]; documents?: Data[]; totalPages?: number; resources?: Resource[]; choices?: Record<string, { id: number; title: string }[]>; history?: Data[]; routes?: Data[]; inbound?: Data[] }
const labels: Record<string, string> = { slug: 'Slug', sortOrder: 'Orden editorial', image: 'Imagen', 'site-settings': 'Ajustes del sitio', tagline: 'Lema', contactName: 'Nombre de contacto', contactEmail: 'Correo de contacto', contactPhone: 'Tel?fono de contacto', mainNavigation: 'Navegaci?n principal', footerNavigation: 'Navegaci?n del pie', seoTitle: 'T?tulo SEO', seoDescription: 'Descripci?n SEO', title: 'Título', summary: 'Resumen', body: 'Contenido', pathname: 'Ruta propuesta', routeChange: 'Cambio de URL publicada', reason: 'Motivo', decision: 'Decisión', note: 'Impacto y plan de enlaces', seo: 'SEO', description: 'Descripción', indexIntent: 'Intención de indexación', reviewAt: 'Próxima revisión', productIdentity: 'Identidad de producto', durationDays: 'Duración (días)', itinerary: 'Itinerario', stage: 'Etapa', inclusions: 'Inclusiones', exclusions: 'Exclusiones', difficulty: 'Dificultad', faq: 'Preguntas frecuentes', question: 'Pregunta', answer: 'Respuesta', parent: 'Término superior', categories: 'Categorías', tags: 'Etiquetas', geographicDescription: 'Información geográfica', activityIdentity: 'Identidad de actividad', tours: 'Tours', destinations: 'Destinos', experiences: 'Experiencias', articles: 'Artículos', pages: 'Páginas', contextualLinks: 'Enlaces contextuales', target: 'Contenido relacionado', highlights: 'Destacados (orden editorial)', caption: 'Leyenda', primaryTopic: 'Tema principal', searchIntent: 'Intención de búsqueda', authorName: 'Autor', editorialKind: 'Tipo editorial', sources: 'Fuentes', pageKind: 'Tipo de página', sections: 'Bloques aprobados', items: 'Selección de contenido', heading: 'Encabezado', mediaReferences: 'Referencias de medios (TER-11)', assetReference: 'Referencia de activo', rightsEvidence: 'Evidencia de autorización', alt: 'Texto alternativo', usage: 'Uso', commercialReference: 'Referencia comercial', verificationEvidence: 'Evidencia verificada', label: 'Etiqueta', market: 'Mercado' }
const label = (key: string) => labels[key] ?? key
Object.assign(labels, { openGraphTitle: 'Título social (Open Graph)', openGraphDescription: 'Descripción social', consultedAt: 'Fecha de consulta', reviewedAt: 'Fecha de revisión', contentUpdatedAt: 'Fecha de actualización', cta: 'Llamada a la acción', url: 'URL de la fuente' })
Object.assign(labels, { asset: 'Medio gobernado' })
const optionLabels: Record<string, string> = { index: 'Indexar (intención editorial)', noindex: 'No indexar', replace: 'Sustituir URL', 'redirect-proposal': 'Proponer redirección (sin activarla)', home: 'Portada', institutional: 'Institucional', 'commercial-hub': 'Hub comercial', library: 'Biblioteca', guide: 'Guía', pillar: 'Pilar', cluster: 'Artículo de cluster', comparison: 'Comparativa', easy: 'Fácil', moderate: 'Moderada', challenging: 'Exigente', expert: 'Experto', gallery: 'Galería', social: 'Imagen social', prose: 'Texto', selection: 'Selección editorial' }
Object.assign(optionLabels, { document: 'Documento privado' })
function Fields({ fields, data, update, choices, readOnly, collection, prefix = '' }: { fields: Field[]; data: Data; update: (data: Data) => void; choices: Workspace['choices']; readOnly: boolean; collection: string; prefix?: string }) {
  return <>{fields.map(field => {
    const value = data[field.name], id = prefix + field.name
    const set = (value: unknown) => update({ ...data, [field.name]: value })
    const title = (field.name === 'parent' && collection === 'destinations' ? 'Destino padre' : label(field.name)) + (field.required ? ' *' : '')
    if (field.type === 'group') return <fieldset key={id}><legend>{title}</legend><Fields fields={field.fields ?? []} data={(value as Data) ?? {}} update={set} choices={choices} readOnly={readOnly} collection={collection} prefix={id + '.'} /></fieldset>
    if (field.type === 'array' || field.type === 'blocks') {
      const rows = Array.isArray(value) ? value as Data[] : []
      return <fieldset key={id}><legend>{title}</legend>{rows.map((row, index) => <fieldset key={index}><legend>{index + 1} {field.blocks?.find(block => block.slug === row.blockType)?.label}</legend>
        <Fields fields={field.type === 'blocks' ? field.blocks?.find(block => block.slug === row.blockType)?.fields ?? [] : field.fields ?? []} data={row} choices={choices} readOnly={readOnly} collection={collection} prefix={`${id}.${index}.`} update={next => set(rows.map((current, at) => at === index ? next : current))} />
        <button type="button" disabled={readOnly} onClick={() => set(rows.filter((_, at) => at !== index))}>Quitar {index + 1}</button>
        {index > 0 && <button type="button" disabled={readOnly} onClick={() => { const next = [...rows]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; set(next) }}>Subir {index + 1}</button>}
      </fieldset>)}{field.type === 'blocks' ? field.blocks?.map(block => <button key={block.slug} type="button" disabled={readOnly} onClick={() => set([...rows, { blockType: block.slug }])}>Añadir {block.label}</button>) : <button type="button" disabled={readOnly} onClick={() => set([...rows, {}])}>Añadir {label(field.name)}</button>}</fieldset>
    }
    if (field.type === 'relationship') {
      const types = typeof field.relationTo === 'string' ? [field.relationTo] : field.relationTo ?? []
      const poly = Array.isArray(field.relationTo)
      const encode = (item: unknown) => poly && item && typeof item === 'object' ? `${(item as Data).relationTo}:${(item as Data).value}` : `${types[0]}:${item}`
      const decode = (key: string) => { const [relationTo, id] = key.split(':'); return poly ? { relationTo, value: Number(id) } : Number(id) }
      const selected = field.hasMany ? (Array.isArray(value) ? value.map(encode) : []) : value ? encode(value) : ''
      const available = types.flatMap(type => (choices?.[type] ?? []).map(doc => ({ key: type + ':' + doc.id, text: label(type) + ': ' + (doc.title || '#' + doc.id) })))
      // Preserve selections outside the current title-search page.
      for (const key of Array.isArray(selected) ? selected : selected ? [selected] : []) {
        if (!available.some(option => option.key === key)) {
          const [type, id] = key.split(':')
          available.push({ key, text: label(type) + ': #' + id })
        }
      }
      return <label key={id} htmlFor={id}>{title}<select id={id} multiple={field.hasMany} value={selected} onChange={event => set(field.hasMany ? Array.from(event.target.selectedOptions).map(option => decode(option.value)) : event.target.value ? decode(event.target.value) : null)}>
        {!field.hasMany && <option value="">Sin selección</option>}{available.map(option => <option key={option.key} value={option.key}>{option.text}</option>)}
      </select></label>
    }
    if (field.type === 'checkbox') return <label key={id} htmlFor={id}><input id={id} type="checkbox" checked={value === undefined ? field.defaultValue === true : value === true} onChange={event => set(event.target.checked)} />{title}</label>
    if (field.type === 'number') return <label key={id} htmlFor={id}>{title}<input id={id} type="number" step={field.step} min={field.min} max={field.max} value={typeof value === 'number' ? value : ''} onChange={event => set(event.target.value === '' ? null : event.target.valueAsNumber)} /></label>
    if (field.type === 'select') return <label key={id} htmlFor={id}>{title}<select id={id} value={String(value ?? '')} onChange={event => set(event.target.value || null)}><option value="">Seleccionar</option>{field.options?.map(option => { const key = typeof option === 'string' ? option : option.value; return <option key={key} value={key}>{typeof option === 'string' ? optionLabels[option] ?? option : option.label}</option> })}</select></label>
    if (field.type === 'richText') return <StructuredEditor key={id} id={id} title={title} value={value} update={set} choices={choices} readOnly={readOnly} />
    if (field.type === 'textarea') return <label key={id} htmlFor={id}>{title}<textarea id={id} rows={5} value={String(value ?? '')} onChange={event => set(event.target.value)} /></label>
    return <label key={id} htmlFor={id}>{title}<input id={id} type={field.type === 'date' ? 'date' : 'text'} value={field.type === 'date' ? String(value ?? '').slice(0, 10) : String(value ?? '')} onChange={event => set(event.target.value || null)} /></label>
  })}</>
}

async function request(url: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(url, { signal, credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  const data = await response.json()
  if (!response.ok) throw new Error(data.errors?.[0]?.message ?? 'No se pudo completar la operación.')
  return data
}

export function EditorialWorkspace() {
  const [workspace, setWorkspace] = useState<Workspace>({ sites: [] })
  const [selected, setSelected] = useState<Selection>({ siteId: '', collection: 'pages', id: '', page: 1 })
  const { siteId, collection, id, page } = selected
  const [content, setContent] = useState<Data>({}), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false)
  const [pathCheck, setPathCheck] = useState(''), [choiceQuery, setChoiceQuery] = useState('')
  const [saved, setSaved] = useState(snapshot({})), [loadedKey, setLoadedKey] = useState('')
  const [generation, setGeneration] = useState(0)
  const [pending, setPending] = useState<null | (() => void)>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const operation = useRef(false), sequence = useRef(0), choiceSequence = useRef(0)
  const selectionRef = useRef(selected)
  const acknowledged = useRef<{ selection: Selection; version: string } | null>(null)
  const local = useRef<Data>({}), baseline = useRef(snapshot({}))
  const desiredKey = key(selected), dirty = snapshot(content) !== saved, loading = loadedKey !== desiredKey
  const resource = workspace.resources?.find(row => row.document_id === id)
  const site = workspace.sites.find(site => site.site_id === siteId)
  const editor = site?.roles.includes('editor') && site.status !== 'archived'
  const updateContent = (next: Data) => { local.current = next; setContent(next) }
  const apply = useCallback((next: Workspace, value: Selection) => {
    const doc = next.documents?.find(doc => String(doc.id) === value.id)
    const data = doc ? Object.fromEntries((next.fields ?? []).map(field => [field.name, doc[field.name]])) : {}
    local.current = data; baseline.current = snapshot(data)
    setWorkspace(next); setContent(data); setSaved(snapshot(data)); setLoadedKey(key(value)); setGeneration(previous => previous + 1)
  }, [])
  const navigate = (next: Selection) => {
    if (next.siteId !== selectionRef.current.siteId) {
      setWorkspace(previous => ({ sites: previous.sites, models: previous.models }))
      local.current = {}; baseline.current = snapshot({})
      setContent({}); setSaved(snapshot({})); setChoiceQuery('')
    }
    sequence.current++; choiceSequence.current++; selectionRef.current = next; acknowledged.current = null; setSelected(next); setNotice(''); setPathCheck('')
  }
  const protect = (action: () => void) => {
    if (operation.current) return
    if (snapshot(local.current) !== baseline.current) setPending(() => action)
    else action()
  }
  useEffect(() => {
    if (loadedKey === desiredKey) return
    const controller = new AbortController(), token = ++sequence.current
    request('/api/editorial/workspace?' + query(selected), undefined, controller.signal).then(next => {
      if (token === sequence.current) { apply(next, selected); setError('') }
    }).catch(error => { if (!controller.signal.aborted && token === sequence.current) setError(error.message) })
    return () => { controller.abort() }
  }, [selected, loadedKey, desiredKey, apply])
  useEffect(() => {
    if (pending) dialog.current?.showModal()
    else dialog.current?.close()
  }, [pending])
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (snapshot(local.current) !== baseline.current || operation.current) { event.preventDefault(); event.returnValue = '' }
    }
    const click = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank' || anchor.hasAttribute('download') || anchor.getAttribute('href')?.startsWith('#') || anchor.href === location.href) return
      if (snapshot(local.current) !== baseline.current || operation.current) {
        event.preventDefault(); event.stopImmediatePropagation()
        if (!operation.current) setPending(() => () => { baseline.current = snapshot(local.current); window.location.assign(anchor.href) })
      }
    }
    // A sentinel keeps Back/Forward on this editor until the user decides.
    const sentinel = { ...history.state, editorialGuard: true }
    history.pushState(sentinel, '', location.href)
    const pop = () => {
      if (snapshot(local.current) !== baseline.current || operation.current) {
        history.pushState(sentinel, '', location.href)
        if (!operation.current) setPending(() => () => { baseline.current = snapshot(local.current); window.removeEventListener('popstate', pop); history.go(-2) })
      } else { window.removeEventListener('popstate', pop); history.back() }
    }
    window.addEventListener('beforeunload', unload); document.addEventListener('click', click, true); window.addEventListener('popstate', pop)
    return () => { window.removeEventListener('beforeunload', unload); document.removeEventListener('click', click, true); window.removeEventListener('popstate', pop) }
  }, [])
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
      const ack = acknowledged.current
      const effectiveAction = action === 'create' && ack ? 'edit' : action
      const result = await request(`/api/${collection}/editorial`, { action: effectiveAction, ...(effectiveAction === 'create' ? { siteId, content: local.current } : { id: ack?.selection.id ?? id, expectedVersion: ack?.version ?? resource?.version_id, ...(effectiveAction === 'edit' ? { content: local.current } : {}) }) })
      // Retain acknowledged identity/version even if the following read fails.
      const nextSelection = { ...selected, id: result.id, page: 1 }
      acknowledged.current = { selection: nextSelection, version: result.version }
      const next = await request('/api/editorial/workspace?' + query(nextSelection))
      if (token !== sequence.current) return false
      apply(next, nextSelection); selectionRef.current = nextSelection; acknowledged.current = null; setSelected(nextSelection)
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
  return <main className="editorial-workspace"><style>{`
    .editorial-workspace{max-width:1000px;margin:32px auto;padding:24px}
    .editorial-workspace label{display:block;margin:14px 0}
    .editorial-workspace input,.editorial-workspace textarea,.editorial-workspace select{display:block;width:100%;padding:10px;margin-top:5px;border:1px solid var(--theme-elevation-300);background:var(--theme-input-bg);color:var(--theme-text)}
    .editorial-workspace fieldset{margin:18px 0;padding:18px;border:1px solid var(--theme-elevation-300)}
    .editorial-workspace button{padding:10px 16px;margin:5px;border:1px solid var(--theme-elevation-400);cursor:pointer}
    .editorial-workspace [role=alert]{padding:16px;border:2px solid #b54242}
    .editor-body{min-height:160px;border:1px solid var(--theme-elevation-300);padding:16px}.editor-bold{font-weight:bold}.editor-italic{font-style:italic}.editor-link{color:var(--theme-success-600);text-decoration:underline}.editorial-workspace dialog{max-width:600px;background:var(--theme-elevation-0);color:var(--theme-text)}
    .editorial-workspace button:disabled{opacity:.5;cursor:default}
  `}</style><h1>Espacio editorial</h1><p>Los formularios nativos son de consulta; guarde y revise aquí.</p>
    <label htmlFor="editorial-site">Sitio</label><select id="editorial-site" disabled={busy} value={siteId} onChange={event => { const value = event.target.value; protect(() => navigate({ ...selected, siteId: value, id: '', page: 1 })) }}><option value="">Seleccione un sitio</option>{workspace.sites.map(site => <option key={site.site_id} value={site.site_id}>{site.name} ({site.status})</option>)}</select>
    {!loading && !workspace.sites.length && <p>No tiene membresías editoriales vigentes. Otro administrador debe conceder los roles por sitio.</p>}
    {loading && <p role="status">Cargando la versión del servidor…</p>}
    {siteId && <><p>Roles: {site?.roles.join(', ')}</p><label htmlFor="editorial-type">Tipo de contenido</label><select id="editorial-type" disabled={busy} value={collection} onChange={event => { const value = event.target.value; protect(() => navigate({ ...selected, collection: value, id: '', page: 1 })) }}>{workspace.models?.map(model => <option key={model.slug} value={model.slug}>{model.label}</option>)}</select>
      <label htmlFor="editorial-document">Documento</label><select id="editorial-document" disabled={busy} value={id} onChange={event => { const value = event.target.value; protect(() => navigate({ ...selected, id: value })) }}><option value="">Nuevo borrador</option>{workspace.documents?.map(doc => <option key={String(doc.id)} value={String(doc.id)}>{String(doc.title || '#' + doc.id)}</option>)}</select>
      {(workspace.totalPages ?? 1) > 1 && <div><button disabled={page <= 1 || busy} onClick={() => protect(() => navigate({ ...selected, id: '', page: page - 1 }))}>Documentos anteriores</button><span>Página {page} de {workspace.totalPages}</span><button disabled={page >= (workspace.totalPages ?? 1) || busy} onClick={() => protect(() => navigate({ ...selected, id: '', page: page + 1 }))}>Más documentos</button></div>}
      <label htmlFor="editorial-choices">Buscar relaciones por título</label><input id="editorial-choices" value={choiceQuery} onChange={event => setChoiceQuery(event.target.value)} /><button type="button" onClick={() => void searchChoices()}>Buscar contenidos relacionados</button>
      <p>Estado: {resource?.state ?? 'nuevo'} · Versión: {resource?.version_id ?? 'sin guardar'}</p>
      {workspace.fields?.some(field => field.name === 'pathname') && <><p>Ruta publicada: <strong>{resource?.published_pathname ?? 'ninguna'}</strong></p>
      <p role="status">{content.pathname ? pathCheck : 'Introduzca una ruta relativa; el dominio está pendiente de aprobación.'}</p></>}
      <p>Guardar un borrador conserva la versión publicada. Las relaciones usan IDs y mantienen sus enlaces al cambiar una ruta.</p>
      <form onSubmit={event => { event.preventDefault(); void run(id ? 'edit' : 'create') }}>
        <fieldset disabled={!editor || busy || loading}><legend>Contenido de la versión</legend><Fields key={generation} fields={workspace.fields ?? []} data={content} update={updateContent} choices={workspace.choices} readOnly={!editor || busy || loading} collection={collection} /><button type="submit">Guardar borrador</button></fieldset>
      </form>
      {dirty && <p role="status">Hay cambios sin guardar. Guarde el borrador para revisar esta versión.</p>}
      {resource && !dirty && !loading && <div aria-label="Acciones editoriales">
        {editor && ['draft', 'rejected'].includes(resource.state) && <button disabled={busy} onClick={() => void run('submit')}>Enviar a revisión</button>}
        {editor && ['in-review', 'approved', 'rejected'].includes(resource.state) && <button disabled={busy} onClick={() => void run('return')}>Devolver a borrador</button>}
        {site?.status !== 'archived' && site?.roles.includes('reviewer') && resource.state === 'in-review' && <><button disabled={busy} onClick={() => void run('approve')}>Aprobar versión</button><button disabled={busy} onClick={() => void run('reject')}>Rechazar versión</button></>}
        {site?.roles.includes('publisher') && site.status === 'active' && resource.state === 'approved' && <button disabled={busy} onClick={() => void run('publish')}>Publicar versión aprobada</button>}
      </div>}
      <button disabled={busy} onClick={() => protect(() => void reload())}>Recargar versión guardada</button>
      <details><summary>Enlaces potencialmente afectados ({workspace.inbound?.length ?? 0})</summary><ul>{workspace.inbound?.map((link, at) => <li key={at}>{String(link.collection)} #{String(link.document_id)} · {String(link.slot)} · {String(link.field_path)}</li>)}</ul></details>
      <details><summary>Historial de decisiones y rutas</summary><ul>{workspace.history?.map((event, at) => <li key={at}>{String(event.occurred_at)}: {String(event.action)} · usuario #{String(event.actor_id)} · versión {String(event.version_id)}{event.next_slug ? ` ? Slug: ${event.previous_slug ?? '?'} ? ${event.next_slug}` : ''}</li>)}</ul><ul>{workspace.routes?.map((event, at) => <li key={at}>{String(event.occurred_at)}: {String(event.old_pathname ?? 'nueva')} → {String(event.pathname)} · {String(event.decision ?? '')} · {String(event.reason ?? '')} · {String(event.note ?? '')}</li>)}</ul></details>
    </>}{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <dialog ref={dialog} aria-labelledby="unsaved-title" onCancel={event => { event.preventDefault(); setPending(null) }}>
      <h2 id="unsaved-title">Cambios sin guardar</h2><p>Puede guardar el borrador, continuar editando o descartar estos cambios.</p>
      <button type="button" disabled={busy} onClick={() => setPending(null)}>Continuar editando</button>
      <button type="button" disabled={busy || !editor || loading} onClick={async () => { const next = pending; if (await run(id ? 'edit' : 'create')) { setPending(null); next?.() } }}>Guardar y continuar</button>
      <button type="button" disabled={busy} onClick={() => { const next = pending; setPending(null); next?.() }}>Descartar y continuar</button>
    </dialog>
  </main>
}
