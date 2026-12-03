'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'

import { StructuredEditor } from './StructuredEditor'
import { snapshot } from './draftState'

type Data = Record<string, unknown>
type Field = { name: string; type: string; required?: boolean; fields?: Field[]; blocks?: { slug: string; fields: Field[] }[]; options?: (string | { label: string; value: string })[]; relationTo?: string | string[]; hasMany?: boolean }
type Site = { site_id: string; name: string; roles: string[]; status: string }
type Resource = { document_id: string; version_id: string; state: string; published_pathname?: string }
type Selection = { siteId: string; collection: string; id: string; page: number }
const key = (value: Selection) => [value.siteId, value.collection, value.id, value.page].join('|')
const query = (value: Selection) => new URLSearchParams({ ...(value.siteId ? { siteId: value.siteId, collection: value.collection } : {}), page: String(value.page), ...(value.id ? { id: value.id } : {}) })

type Workspace = { sites: Site[]; fields?: Field[]; documents?: Data[]; totalPages?: number; resources?: Resource[]; choices?: Record<string, { id: number; title: string }[]>; history?: Data[]; routes?: Data[]; inbound?: Data[] }
const labels: Record<string, string> = { title: 'Título', summary: 'Resumen', body: 'Contenido', pathname: 'Ruta propuesta', routeChange: 'Cambio de URL publicada', reason: 'Motivo', decision: 'Decisión', note: 'Impacto y plan de enlaces', seo: 'SEO', description: 'Descripción', indexIntent: 'Intención de indexación', reviewAt: 'Próxima revisión', productIdentity: 'Identidad de producto', durationDays: 'Duración (días)', itinerary: 'Itinerario', stage: 'Etapa', inclusions: 'Inclusiones', exclusions: 'Exclusiones', difficulty: 'Dificultad', faq: 'Preguntas frecuentes', question: 'Pregunta', answer: 'Respuesta', parent: 'Destino padre', geographicDescription: 'Información geográfica', activityIdentity: 'Identidad de actividad', tours: 'Tours', destinations: 'Destinos', experiences: 'Experiencias', articles: 'Artículos', pages: 'Páginas', contextualLinks: 'Enlaces contextuales', target: 'Contenido relacionado', highlights: 'Destacados (orden editorial)', caption: 'Leyenda', primaryTopic: 'Tema principal', searchIntent: 'Intención de búsqueda', authorName: 'Autor', editorialKind: 'Tipo editorial', sources: 'Fuentes', pageKind: 'Tipo de página', sections: 'Bloques aprobados', items: 'Selección de contenido', heading: 'Encabezado', mediaReferences: 'Referencias de medios (TER-11)', assetReference: 'Referencia de activo', rightsEvidence: 'Evidencia de autorización', alt: 'Texto alternativo', usage: 'Uso', commercialReference: 'Referencia comercial', verificationEvidence: 'Evidencia verificada', label: 'Etiqueta', market: 'Mercado' }
const label = (key: string) => labels[key] ?? key
Object.assign(labels, { openGraphTitle: 'Título social (Open Graph)', openGraphDescription: 'Descripción social', consultedAt: 'Fecha de consulta', reviewedAt: 'Fecha de revisión', contentUpdatedAt: 'Fecha de actualización', cta: 'Llamada a la acción', url: 'URL de la fuente' })
const optionLabels: Record<string, string> = { index: 'Indexar (intención editorial)', noindex: 'No indexar', replace: 'Sustituir URL', 'redirect-proposal': 'Proponer redirección (sin activarla)', home: 'Portada', institutional: 'Institucional', 'commercial-hub': 'Hub comercial', library: 'Biblioteca', guide: 'Guía', pillar: 'Pilar', cluster: 'Artículo de cluster', comparison: 'Comparativa', easy: 'Fácil', moderate: 'Moderada', challenging: 'Exigente', expert: 'Experto', gallery: 'Galería', social: 'Imagen social', prose: 'Texto', selection: 'Selección editorial' }
function Fields({ fields, data, update, choices, readOnly, prefix = '' }: { fields: Field[]; data: Data; update: (data: Data) => void; choices: Workspace['choices']; readOnly: boolean; prefix?: string }) {
  return <>{fields.map(field => {
    const value = data[field.name], id = prefix + field.name
    const set = (value: unknown) => update({ ...data, [field.name]: value })
    const title = label(field.name) + (field.required ? ' *' : '')
    if (field.type === 'group') return <fieldset key={id}><legend>{title}</legend><Fields fields={field.fields ?? []} data={(value as Data) ?? {}} update={set} choices={choices} readOnly={readOnly} prefix={id + '.'} /></fieldset>
    if (field.type === 'array' || field.type === 'blocks') {
      const rows = Array.isArray(value) ? value as Data[] : []
      return <fieldset key={id}><legend>{title}</legend>{rows.map((row, index) => <fieldset key={index}><legend>{index + 1}</legend>
        <Fields fields={field.type === 'blocks' ? field.blocks?.find(block => block.slug === row.blockType)?.fields ?? [] : field.fields ?? []} data={row} choices={choices} readOnly={readOnly} prefix={`${id}.${index}.`} update={next => set(rows.map((current, at) => at === index ? next : current))} />
        <button type="button" onClick={() => set(rows.filter((_, at) => at !== index))}>Quitar {index + 1}</button>
        {index > 0 && <button type="button" onClick={() => { const next = [...rows]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; set(next) }}>Subir {index + 1}</button>}
      </fieldset>)}{field.type === 'blocks' ? field.blocks?.map(block => <button key={block.slug} type="button" onClick={() => set([...rows, { blockType: block.slug }])}>Añadir {optionLabels[block.slug] ?? block.slug}</button>) : <button type="button" onClick={() => set([...rows, {}])}>Añadir {label(field.name)}</button>}</fieldset>
    }
    if (field.type === 'relationship') {
      const types = typeof field.relationTo === 'string' ? [field.relationTo] : field.relationTo ?? []
      const poly = Array.isArray(field.relationTo)
      const encode = (item: unknown) => poly && item && typeof item === 'object' ? `${(item as Data).relationTo}:${(item as Data).value}` : `${types[0]}:${item}`
      const decode = (key: string) => { const [relationTo, id] = key.split(':'); return poly ? { relationTo, value: Number(id) } : Number(id) }
      const selected = field.hasMany ? (Array.isArray(value) ? value.map(encode) : []) : value ? encode(value) : ''
      return <label key={id} htmlFor={id}>{title}<select id={id} multiple={field.hasMany} value={selected} onChange={event => set(field.hasMany ? Array.from(event.target.selectedOptions).map(option => decode(option.value)) : event.target.value ? decode(event.target.value) : null)}>
        {!field.hasMany && <option value="">Sin selección</option>}{types.flatMap(type => (choices?.[type] ?? []).map(doc => <option key={`${type}:${doc.id}`} value={`${type}:${doc.id}`}>{label(type)}: {doc.title || '#' + doc.id}</option>))}
      </select></label>
    }
    if (field.type === 'select') return <label key={id} htmlFor={id}>{title}<select id={id} value={String(value ?? '')} onChange={event => set(event.target.value || null)}><option value="">Seleccionar</option>{field.options?.map(option => { const key = typeof option === 'string' ? option : option.value; return <option key={key} value={key}>{typeof option === 'string' ? optionLabels[option] ?? option : option.label}</option> })}</select></label>
    if (field.type === 'richText') return <StructuredEditor key={id} id={id} title={title} value={value} update={set} choices={choices} readOnly={readOnly} />
    if (field.type === 'textarea') return <label key={id} htmlFor={id}>{title}<textarea id={id} rows={5} value={String(value ?? '')} onChange={event => set(event.target.value)} /></label>
    return <label key={id} htmlFor={id}>{title}<input id={id} type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'} value={field.type === 'date' ? String(value ?? '').slice(0, 10) : String(value ?? '')} onChange={event => set(field.type === 'number' ? event.target.value === '' ? null : Number(event.target.value) : event.target.value || null)} /></label>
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
  const [section, setSection] = useState<'content' | 'seo' | 'publication'>('content')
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
  const navigate = (next: Selection) => { sequence.current++; choiceSequence.current++; selectionRef.current = next; acknowledged.current = null; setSelected(next); setNotice(''); setPathCheck('') }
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
      const result = await request('/api/editorial/workspace?' + new URLSearchParams({ siteId, mode: 'choices', q: choiceQuery }))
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
  const mainFields = allFields.filter(field => field.name !== 'seo' && field.name !== 'routeChange' && !isRelation(field))
  const seoFields = ['seo', 'routeChange'].flatMap(name => allFields.filter(field => field.name === name))
  const relationFields = allFields.filter(isRelation)
  const stateLabels: Record<string, string> = { draft: 'Borrador', 'in-review': 'En revisión', approved: 'Aprobado', rejected: 'Rechazado', published: 'Publicado' }
  const siteStates: Record<string, string> = { draft: 'borrador', active: 'activo', archived: 'archivado' }
  const roleLabels: Record<string, string> = { editor: 'Editor', reviewer: 'Revisor', publisher: 'Publicador' }
  const stateLabel = resource ? stateLabels[resource.state] ?? resource.state : 'Nuevo'

  return <main className="editorial-workspace">
    <header className="editorial-header">
      <div><p className="editorial-eyebrow">CONTENIDO / GESTIÓN EDITORIAL</p><h1>Espacio editorial</h1><p>Una pieza, una ruta canónica por sitio.</p></div>
      <div className="editorial-header-actions">
        {siteId && <button type="button" className="editorial-button" disabled={busy} onClick={() => protect(() => void reload())}>Recargar versión guardada</button>}
        {siteId && <button type="submit" form="editorial-form" className="editorial-button editorial-button--primary" disabled={!editor || busy || loading}>Guardar borrador</button>}
      </div>
    </header>
    <div className="editorial-status" aria-label="Estado del documento">
      <span className="status-pill"><i /> Estado: {stateLabel}</span>
      <span className="status-pill">Versión: {resource?.version_id ?? 'sin guardar'}</span>
      <span className="status-pill">Ruta publicada: {resource?.published_pathname ?? 'ninguna'}</span>
      {dirty && <span className="status-pill status-pill--dirty">Cambios sin guardar</span>}
    </div>
    {error && <p className="editorial-message editorial-message--error" role="alert">{error}</p>}
    {notice && <p className="editorial-message" role="status">{notice}</p>}
    {loading && <p className="editorial-muted" role="status">Cargando la versión del servidor…</p>}
    <nav className="editorial-tabs" aria-label="Secciones editoriales">
      {([['content', 'Contenido'], ['seo', 'SEO y relaciones'], ['publication', 'Publicación']] as const).map(([value, name]) =>
        <button key={value} type="button" aria-pressed={section === value} disabled={!siteId} onClick={() => setSection(value)}>{name}</button>)}
    </nav>
    <div className="editorial-layout">
      <div className="editorial-main">
        {!siteId ? <section className="editorial-card editorial-welcome"><span className="editorial-welcome-icon">✦</span><h2>Todo comienza con un sitio</h2><p>Seleccione un sitio para crear, revisar o publicar contenido.</p></section> : <>
          <form id="editorial-form" onSubmit={event => { event.preventDefault(); void run(id ? 'edit' : 'create') }}>
              <section className="editorial-card" hidden={section !== 'content'}><h2>Contenido de la versión</h2><p className="editorial-card-description">Escriba y organice la información principal de esta pieza.</p>
                <fieldset className="editorial-form-fields" disabled={!editor || busy || loading}><Fields key={`content-${generation}`} fields={mainFields} data={content} update={updateContent} choices={workspace.choices} readOnly={!editor || busy || loading} /></fieldset>
                <p className="editorial-hint" role="status">{content.pathname ? pathCheck : 'Introduzca una ruta relativa; el dominio está pendiente de aprobación.'}</p>
              </section>
              <div hidden={section !== 'seo'}>
                <section className="editorial-card"><h2>SEO y ruta</h2><p className="editorial-card-description">Defina cómo se describe y encuentra este contenido.</p>
                  <fieldset className="editorial-form-fields" disabled={!editor || busy || loading}><Fields key={`seo-${generation}`} fields={seoFields} data={content} update={updateContent} choices={workspace.choices} readOnly={!editor || busy || loading} /></fieldset>
                </section>
                <section className="editorial-card"><h2>Relaciones</h2><p className="editorial-card-description">Vincule contenido existente de este mismo sitio.</p>
                  <label htmlFor="editorial-choices">Buscar relaciones por título</label><input id="editorial-choices" value={choiceQuery} onChange={event => setChoiceQuery(event.target.value)} />
                  <button type="button" className="editorial-button" onClick={() => void searchChoices()}>Buscar contenidos relacionados</button>
                  <fieldset className="editorial-form-fields" disabled={!editor || busy || loading}><Fields key={`relations-${generation}`} fields={relationFields} data={content} update={updateContent} choices={workspace.choices} readOnly={!editor || busy || loading} /></fieldset>
                </section>
              </div>
          </form>
          <section className="editorial-card editorial-publication" hidden={section !== 'publication'}>
            <p className="editorial-eyebrow">FLUJO EDITORIAL</p><h2>Revisión y publicación</h2>
            <p className="editorial-card-description">Cada versión debe ser revisada por una persona distinta de su autor antes de publicarse.</p>
            <div className="publication-state"><span className="publication-state__dot" /><div><strong>{stateLabel}</strong><p>Versión {resource?.version_id ?? 'sin guardar'} · {resource?.published_pathname ? `Ruta publicada: ${resource.published_pathname}` : 'Aún no hay una ruta publicada'}</p></div></div>
            {dirty && <p className="editorial-hint">Guarde los cambios para realizar una acción editorial.</p>}
            {!resource && <p className="editorial-hint">Guarde el borrador para iniciar el flujo de revisión.</p>}
            {resource && !dirty && !loading && <div className="editorial-actions" aria-label="Acciones editoriales">
              {editor && ['draft', 'rejected'].includes(resource.state) && <button className="editorial-button editorial-button--primary" disabled={busy} onClick={() => void run('submit')}>Enviar a revisión</button>}
              {editor && ['in-review', 'approved', 'rejected'].includes(resource.state) && <button className="editorial-button" disabled={busy} onClick={() => void run('return')}>Devolver a borrador</button>}
              {site?.status !== 'archived' && site?.roles.includes('reviewer') && resource.state === 'in-review' && <><button className="editorial-button editorial-button--primary" disabled={busy} onClick={() => void run('approve')}>Aprobar versión</button><button className="editorial-button" disabled={busy} onClick={() => void run('reject')}>Rechazar versión</button></>}
              {site?.roles.includes('publisher') && site.status === 'active' && resource.state === 'approved' && <button className="editorial-button editorial-button--primary" disabled={busy} onClick={() => void run('publish')}>Publicar versión aprobada</button>}
            </div>}
          </section>
        </>}
      </div>
      <aside className="editorial-aside">
        <section className="editorial-card editorial-document"><h2>Documento</h2>
          <label htmlFor="editorial-site">Sitio</label><select id="editorial-site" disabled={busy} value={siteId} onChange={event => { const value = event.target.value; protect(() => navigate({ ...selected, siteId: value, id: '', page: 1 })) }}><option value="">Seleccione un sitio</option>{workspace.sites.map(site => <option key={site.site_id} value={site.site_id}>{site.name} ({siteStates[site.status] ?? site.status})</option>)}</select>
          {!loading && !workspace.sites.length && <p className="editorial-hint">No tiene membresías editoriales vigentes. Otro administrador debe conceder los roles por sitio.</p>}
          {siteId && <>
            <label htmlFor="editorial-type">Tipo de contenido</label><select id="editorial-type" disabled={busy} value={collection} onChange={event => { const value = event.target.value; protect(() => navigate({ ...selected, collection: value, id: '', page: 1 })) }}>{['pages', 'tours', 'destinations', 'experiences', 'articles'].map(type => <option key={type} value={type}>{label(type)}</option>)}</select>
            <label htmlFor="editorial-document">Documento</label><select id="editorial-document" disabled={busy} value={id} onChange={event => { const value = event.target.value; protect(() => navigate({ ...selected, id: value })) }}><option value="">Nuevo borrador</option>{workspace.documents?.map(doc => <option key={String(doc.id)} value={String(doc.id)}>{String(doc.title || '#' + doc.id)}</option>)}</select>
            {(workspace.totalPages ?? 1) > 1 && <div className="editorial-pagination"><button type="button" disabled={page <= 1 || busy} onClick={() => protect(() => navigate({ ...selected, id: '', page: page - 1 }))}>Anterior</button><span>Página {page}</span><button type="button" disabled={page >= (workspace.totalPages ?? 1) || busy} onClick={() => protect(() => navigate({ ...selected, id: '', page: page + 1 }))}>Siguiente</button></div>}
            <dl className="document-meta"><div><dt>Estado</dt><dd>{stateLabel}</dd></div><div><dt>Versión</dt><dd>{resource?.version_id ?? 'Sin guardar'}</dd></div><div><dt>Ruta publicada</dt><dd>{resource?.published_pathname ?? 'Ninguna'}</dd></div><div><dt>Roles</dt><dd>{site?.roles.map(role => roleLabels[role] ?? role).join(', ')}</dd></div></dl>
          </>}
        </section>
        {siteId && <div className="editorial-card editorial-activity">
          <details><summary>Enlaces potencialmente afectados <span>{workspace.inbound?.length ?? 0}</span></summary><ul>{workspace.inbound?.map((link, at) => <li key={at}>{String(link.collection)} #{String(link.document_id)} · {String(link.slot)} · {String(link.field_path)}</li>)}</ul></details>
          <details><summary>Historial de decisiones y rutas</summary><ul>{workspace.history?.map((event, at) => <li key={at}>{String(event.occurred_at)}: {String(event.action)} · usuario #{String(event.actor_id)} · versión {String(event.version_id)}</li>)}</ul><ul>{workspace.routes?.map((event, at) => <li key={at}>{String(event.occurred_at)}: {String(event.old_pathname ?? 'nueva')} → {String(event.pathname)} · {String(event.decision ?? '')} · {String(event.reason ?? '')} · {String(event.note ?? '')}</li>)}</ul></details>
        </div>}
      </aside>
    </div>
    <dialog ref={dialog} aria-labelledby="unsaved-title" onCancel={event => { event.preventDefault(); setPending(null) }}>
      <h2 id="unsaved-title">Cambios sin guardar</h2><p>Puede guardar el borrador, continuar editando o descartar estos cambios.</p>
      <div className="editorial-dialog-actions"><button type="button" className="editorial-button" disabled={busy} onClick={() => setPending(null)}>Continuar editando</button>
      <button type="button" className="editorial-button editorial-button--primary" disabled={busy || !editor || loading} onClick={async () => { const next = pending; if (await run(id ? 'edit' : 'create')) { setPending(null); next?.() } }}>Guardar y continuar</button>
      <button type="button" className="editorial-button" disabled={busy} onClick={() => { const next = pending; setPending(null); next?.() }}>Descartar y continuar</button></div>
    </dialog>
  </main>
}
