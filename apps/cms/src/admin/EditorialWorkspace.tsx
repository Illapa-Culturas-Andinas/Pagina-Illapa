'use client'

import React, { useCallback, useEffect, useState } from 'react'

type Data = Record<string, unknown>
type Field = { name: string; type: string; required?: boolean; fields?: Field[]; blocks?: { slug: string; fields: Field[] }[]; options?: (string | { label: string; value: string })[]; relationTo?: string | string[]; hasMany?: boolean }
type Site = { site_id: string; name: string; roles: string[]; status: string }
type Resource = { document_id: string; version_id: string; state: string; published_pathname?: string }
type Workspace = { sites: Site[]; fields?: Field[]; documents?: Data[]; totalPages?: number; resources?: Resource[]; choices?: Record<string, { id: number; title: string }[]>; history?: Data[]; routes?: Data[]; inbound?: Data[] }
const labels: Record<string, string> = { title: 'Título', summary: 'Resumen', body: 'Contenido', pathname: 'Ruta propuesta', routeChange: 'Cambio de URL publicada', reason: 'Motivo', decision: 'Decisión', note: 'Impacto y plan de enlaces', seo: 'SEO', description: 'Descripción', indexIntent: 'Intención de indexación', reviewAt: 'Próxima revisión', productIdentity: 'Identidad de producto', durationDays: 'Duración (días)', itinerary: 'Itinerario', stage: 'Etapa', inclusions: 'Inclusiones', exclusions: 'Exclusiones', difficulty: 'Dificultad', faq: 'Preguntas frecuentes', question: 'Pregunta', answer: 'Respuesta', parent: 'Destino padre', geographicDescription: 'Información geográfica', activityIdentity: 'Identidad de actividad', tours: 'Tours', destinations: 'Destinos', experiences: 'Experiencias', articles: 'Artículos', pages: 'Páginas', contextualLinks: 'Enlaces contextuales', target: 'Contenido relacionado', highlights: 'Destacados (orden editorial)', caption: 'Leyenda', primaryTopic: 'Tema principal', searchIntent: 'Intención de búsqueda', authorName: 'Autor', editorialKind: 'Tipo editorial', sources: 'Fuentes', pageKind: 'Tipo de página', sections: 'Bloques aprobados', items: 'Selección de contenido', heading: 'Encabezado', mediaReferences: 'Referencias de medios (TER-11)', assetReference: 'Referencia de activo', rightsEvidence: 'Evidencia de autorización', alt: 'Texto alternativo', usage: 'Uso', commercialReference: 'Referencia comercial', verificationEvidence: 'Evidencia verificada', label: 'Etiqueta', market: 'Mercado' }
const label = (key: string) => labels[key] ?? key
Object.assign(labels, { openGraphTitle: 'Título social (Open Graph)', openGraphDescription: 'Descripción social', consultedAt: 'Fecha de consulta', reviewedAt: 'Fecha de revisión', contentUpdatedAt: 'Fecha de actualización', cta: 'Llamada a la acción', url: 'URL de la fuente' })
const optionLabels: Record<string, string> = { index: 'Indexar (intención editorial)', noindex: 'No indexar', replace: 'Sustituir URL', 'redirect-proposal': 'Proponer redirección (sin activarla)', home: 'Portada', institutional: 'Institucional', 'commercial-hub': 'Hub comercial', library: 'Biblioteca', guide: 'Guía', pillar: 'Pilar', cluster: 'Artículo de cluster', comparison: 'Comparativa', easy: 'Fácil', moderate: 'Moderada', challenging: 'Exigente', expert: 'Experto', gallery: 'Galería', social: 'Imagen social', prose: 'Texto', selection: 'Selección editorial' }
function richText(text: string) { return { root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: text.split('\n').map(line => ({ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'text', version: 1, text: line, format: 0, detail: 0, mode: 'normal', style: '' }] })) } } }
function plain(value: unknown): string {
  if (!value || typeof value !== 'object') return ''
  const node = value as Data
  if (typeof node.text === 'string') return node.text
  if (node.root) return plain(node.root)
  return Array.isArray(node.children) ? node.children.map(plain).join(node.type === 'root' ? '\n' : '') : ''
}

function Fields({ fields, data, update, choices, prefix = '' }: { fields: Field[]; data: Data; update: (data: Data) => void; choices: Workspace['choices']; prefix?: string }) {
  return <>{fields.map(field => {
    const value = data[field.name], id = prefix + field.name
    const set = (value: unknown) => update({ ...data, [field.name]: value })
    const title = label(field.name) + (field.required ? ' *' : '')
    if (field.type === 'group') return <fieldset key={id}><legend>{title}</legend><Fields fields={field.fields ?? []} data={(value as Data) ?? {}} update={set} choices={choices} prefix={id + '.'} /></fieldset>
    if (field.type === 'array' || field.type === 'blocks') {
      const rows = Array.isArray(value) ? value as Data[] : []
      return <fieldset key={id}><legend>{title}</legend>{rows.map((row, index) => <fieldset key={index}><legend>{index + 1}</legend>
        <Fields fields={field.type === 'blocks' ? field.blocks?.find(block => block.slug === row.blockType)?.fields ?? [] : field.fields ?? []} data={row} choices={choices} prefix={`${id}.${index}.`} update={next => set(rows.map((current, at) => at === index ? next : current))} />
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
    if (field.type === 'richText' || field.type === 'textarea') return <label key={id} htmlFor={id}>{title}<textarea id={id} rows={5} value={field.type === 'richText' ? plain(value) : String(value ?? '')} onChange={event => set(field.type === 'richText' ? richText(event.target.value) : event.target.value)} /></label>
    return <label key={id} htmlFor={id}>{title}<input id={id} type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'} value={field.type === 'date' ? String(value ?? '').slice(0, 10) : String(value ?? '')} onChange={event => set(field.type === 'number' ? event.target.value === '' ? null : Number(event.target.value) : event.target.value || null)} /></label>
  })}</>
}

async function request(url: string, body?: unknown) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  const data = await response.json()
  if (!response.ok) throw new Error(data.errors?.[0]?.message ?? 'No se pudo completar la operación.')
  return data
}

export function EditorialWorkspace() {
  const [workspace, setWorkspace] = useState<Workspace>({ sites: [] })
  const [siteId, setSite] = useState(''), [collection, setCollection] = useState('pages'), [id, setId] = useState('')
  const [content, setContent] = useState<Data>({}), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false)
  const [pathCheck, setPathCheck] = useState('')
  const [page, setPage] = useState(1), [choiceQuery, setChoiceQuery] = useState('')
  const [dirty, setDirty] = useState(false)
  const [loadedKey, setLoadedKey] = useState('')
  const desiredKey = [siteId, collection, id, page].join('|')
  const loading = loadedKey !== desiredKey
  const resource = workspace.resources?.find(row => row.document_id === id)
  const site = workspace.sites.find(site => site.site_id === siteId)
  const editor = site?.roles.includes('editor') && site.status !== 'archived'
  const query = () => new URLSearchParams({ siteId, collection, page: String(page), ...(id ? { id } : {}) })
  const apply = useCallback((next: Workspace, selectedId: string, loadedPage = page) => {
    setWorkspace(next)
    const doc = next.documents?.find(doc => String(doc.id) === selectedId)
    setContent(doc ? Object.fromEntries((next.fields ?? []).map(field => [field.name, doc[field.name]])) : {})
    setDirty(false)
    setLoadedKey([siteId, collection, selectedId, loadedPage].join('|'))
  }, [siteId, collection, page])
  useEffect(() => {
    if (loadedKey === desiredKey) return
    let active = true
    const params = new URLSearchParams({ ...(siteId ? { siteId, collection } : {}), ...(id ? { id } : {}), page: String(page) })
    request('/api/editorial/workspace?' + params).then(next => { if (active) { apply(next, id); setError('') } }).catch(error => { if (active) setError(error.message) })
    return () => { active = false }
  }, [siteId, collection, id, page, loadedKey, desiredKey, apply])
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
  const run = async (action: string) => {
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await request(`/api/${collection}/editorial`, { action, ...(action === 'create' ? { siteId, content } : { id, expectedVersion: resource?.version_id, ...(action === 'edit' ? { content } : {}) }) })
      setId(result.id); setPage(1)
      const next = await request('/api/editorial/workspace?' + new URLSearchParams({ siteId, collection, id: result.id }))
      apply(next, result.id, 1); setNotice(`Operación completada: ${result.state}. Versión ${result.version}.`)
    } catch (error) { setError((error as Error).message + ' Sus cambios permanecen en el formulario; recargue para consultar la versión vigente.') }
    finally { setBusy(false) }
  }
  const searchChoices = async () => {
    try {
      const result = await request('/api/editorial/workspace?' + new URLSearchParams({ siteId, mode: 'choices', q: choiceQuery }))
      setWorkspace(previous => ({ ...previous, choices: Object.fromEntries(Object.entries(result.choices as NonNullable<Workspace['choices']>).map(([type, docs]) => [type,
        [...new Map([...(previous.choices?.[type] ?? []), ...docs].map(doc => [doc.id, doc])).values()]])) }))
      setNotice('Selecciones relacionadas actualizadas. El formulario conserva sus cambios.')
    } catch (error) { setError((error as Error).message) }
  }
  const reload = async () => {
    setBusy(true)
    try { apply(await request('/api/editorial/workspace?' + query()), id); setError('') }
    catch (error) { setError((error as Error).message) }
    finally { setBusy(false) }
  }
  return <main className="editorial-workspace"><style>{`
    .editorial-workspace{max-width:1000px;margin:32px auto;padding:24px}
    .editorial-workspace label{display:block;margin:14px 0}
    .editorial-workspace input,.editorial-workspace textarea,.editorial-workspace select{display:block;width:100%;padding:10px;margin-top:5px;border:1px solid var(--theme-elevation-300);background:var(--theme-input-bg);color:var(--theme-text)}
    .editorial-workspace fieldset{margin:18px 0;padding:18px;border:1px solid var(--theme-elevation-300)}
    .editorial-workspace button{padding:10px 16px;margin:5px;border:1px solid var(--theme-elevation-400);cursor:pointer}
    .editorial-workspace [role=alert]{padding:16px;border:2px solid #b54242}
    .editorial-workspace button:disabled{opacity:.5;cursor:default}
  `}</style><h1>Espacio editorial</h1><p>Una pieza, una ruta canónica por sitio. Los formularios nativos son de consulta; guarde y revise aquí.</p>
    <label htmlFor="editorial-site">Sitio</label><select id="editorial-site" disabled={busy} value={siteId} onChange={event => { setSite(event.target.value); setId(''); setPage(1); setNotice(''); setPathCheck('') }}><option value="">Seleccione un sitio</option>{workspace.sites.map(site => <option key={site.site_id} value={site.site_id}>{site.name} ({site.status})</option>)}</select>
    {!loading && !workspace.sites.length && <p>No tiene membresías editoriales vigentes. Otro administrador debe conceder los roles por sitio.</p>}
    {loading && <p role="status">Cargando la versión del servidor…</p>}
    {siteId && <><p>Roles: {site?.roles.join(', ')}</p><label htmlFor="editorial-type">Tipo de contenido</label><select id="editorial-type" disabled={busy} value={collection} onChange={event => { setCollection(event.target.value); setId(''); setPage(1); setPathCheck('') }}>{['pages', 'tours', 'destinations', 'experiences', 'articles'].map(type => <option key={type} value={type}>{label(type)}</option>)}</select>
      <label htmlFor="editorial-document">Documento</label><select id="editorial-document" disabled={busy} value={id} onChange={event => { setId(event.target.value); setPathCheck('') }}><option value="">Nuevo borrador</option>{workspace.documents?.map(doc => <option key={String(doc.id)} value={String(doc.id)}>{String(doc.title || '#' + doc.id)}</option>)}</select>
      {(workspace.totalPages ?? 1) > 1 && <div><button disabled={page <= 1 || dirty} onClick={() => { setId(''); setPage(page - 1) }}>Documentos anteriores</button><span>Página {page} de {workspace.totalPages}</span><button disabled={page >= (workspace.totalPages ?? 1) || dirty} onClick={() => { setId(''); setPage(page + 1) }}>Más documentos</button></div>}
      <label htmlFor="editorial-choices">Buscar relaciones por título</label><input id="editorial-choices" value={choiceQuery} onChange={event => setChoiceQuery(event.target.value)} /><button type="button" onClick={() => void searchChoices()}>Buscar contenidos relacionados</button>
      <p>Estado: {resource?.state ?? 'nuevo'} · Versión: {resource?.version_id ?? 'sin guardar'}</p>
      <p>Ruta publicada: <strong>{resource?.published_pathname ?? 'ninguna'}</strong></p>
      <p role="status">{content.pathname ? pathCheck : 'Introduzca una ruta relativa; el dominio está pendiente de aprobación.'}</p>
      <p>Guardar un borrador conserva la versión publicada. Las relaciones usan IDs y mantienen sus enlaces al cambiar una ruta.</p>
      <form onSubmit={event => { event.preventDefault(); void run(id ? 'edit' : 'create') }}>
        <fieldset disabled={!editor || busy || loading}><legend>Contenido de la versión</legend><Fields fields={workspace.fields ?? []} data={content} update={next => { setContent(next); setDirty(true) }} choices={workspace.choices} /><button type="submit">Guardar borrador</button></fieldset>
      </form>
      {dirty && <p role="status">Hay cambios sin guardar. Guarde el borrador para revisar esta versión.</p>}
      {resource && !dirty && !loading && <div aria-label="Acciones editoriales">
        {editor && ['draft', 'rejected'].includes(resource.state) && <button disabled={busy} onClick={() => void run('submit')}>Enviar a revisión</button>}
        {editor && ['in-review', 'approved', 'rejected'].includes(resource.state) && <button disabled={busy} onClick={() => void run('return')}>Devolver a borrador</button>}
        {site?.status !== 'archived' && site?.roles.includes('reviewer') && resource.state === 'in-review' && <><button disabled={busy} onClick={() => void run('approve')}>Aprobar versión</button><button disabled={busy} onClick={() => void run('reject')}>Rechazar versión</button></>}
        {site?.roles.includes('publisher') && site.status === 'active' && resource.state === 'approved' && <button disabled={busy} onClick={() => void run('publish')}>Publicar versión aprobada</button>}
      </div>}
      <button disabled={busy} onClick={() => void reload()}>Recargar versión guardada</button>
      <details><summary>Enlaces potencialmente afectados ({workspace.inbound?.length ?? 0})</summary><ul>{workspace.inbound?.map((link, at) => <li key={at}>{String(link.collection)} #{String(link.document_id)} · {String(link.slot)} · {String(link.field_path)}</li>)}</ul></details>
      <details><summary>Historial de decisiones y rutas</summary><ul>{workspace.history?.map((event, at) => <li key={at}>{String(event.occurred_at)}: {String(event.action)} · usuario #{String(event.actor_id)} · versión {String(event.version_id)}</li>)}</ul><ul>{workspace.routes?.map((event, at) => <li key={at}>{String(event.occurred_at)}: {String(event.old_pathname ?? 'nueva')} → {String(event.pathname)} · {String(event.decision ?? '')} · {String(event.reason ?? '')} · {String(event.note ?? '')}</li>)}</ul></details>
    </>}{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </main>
}
