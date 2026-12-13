'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'

import { DraftDiagnosticsPanel } from './DraftDiagnostics'
import { PageComposition } from './templates/PageComposition'
import { ProfileData, ProfileSelector, currentProfile, type PanelProfile } from './ProfileSection'
import { snapshot } from './draftState'
import { editorialHref, editorialModuleModels, parseEditorialLocation, type EditorialLocation, type EditorialModule } from './navigation/editorialUrl'
import { useRecordTitle } from './navigation/NavigationProvider'
import { UnsavedChangesDialog } from './navigation/UnsavedChangesDialog'
import { useUnsavedChangesGuard } from './navigation/useUnsavedChangesGuard'
import { Fields, label, labels, type Choice, type Data, type Field } from './editorial/fields'
import { decisionSummary, followLink, request, restoreBlocked, stateSummary } from './editorial/request'
import { PageListing } from './editorial/PageListing'
import { TermListing } from './editorial/TermListing'
import { ParentField } from './editorial/ParentField'
import { PublicationPanel, type EditorialAction, type EditorialResource } from './editorial/PublicationPanel'
import { HistoryPanel } from './editorial/HistoryPanel'
import { PublishedPagePanel } from './editorial/PublishedPage'
import { previewAvailable, previewLinkHref, publishedReason, publishedSiteReason } from './editorial/publishedText'
import { SettingsEditor } from './editorial/SettingsEditor'
import { editorialModelCapability, pageCapabilities, type SiteCapability } from '../access/capabilities'
import type { TermListRow } from '../editorial/listing'

type Site = { site_id: string; name: string; roleNames: string[]; capabilities: SiteCapability[]; status: string }
/** `prefill` is the proposed parent of a new subcategory (URL `padre`). */
type Selection = { siteId: string; collection: string; id: string; page: number; prefill: string }
/** ADR-007 §2.1: the editorial modules shown by the navigation. The URL contract
 * and the models of each module live in `navigation/editorialUrl.ts` (TER-43). */
const modules: Record<EditorialModule, { title: string; eyebrow: string; models: readonly string[] }> = {
  paginas: { title: 'Páginas', eyebrow: 'CONTENIDO / PÁGINAS', models: editorialModuleModels.paginas },
  categorias: { title: 'Categorías', eyebrow: 'CONTENIDO / CATEGORÍAS Y ETIQUETAS', models: editorialModuleModels.categorias },
  heredado: { title: 'Contenido heredado', eyebrow: 'CONFIGURACIÓN / CONTENIDO HEREDADO', models: editorialModuleModels.heredado },
  ajustes: { title: 'Ajustes del sitio', eyebrow: 'CONFIGURACIÓN / SITIO ACTIVO', models: editorialModuleModels.ajustes },
}
/** Modules whose entry is a listing and whose records use the sectioned editor
 * (corrección funcional 07-12-2026). The other modules keep their document
 * selector until their own unit replaces it. */
const listed = (module: EditorialModule) => module === 'paginas' || module === 'categorias'
type ActiveSite = { active: string | null; sites: { siteId: string; name: string }[] }
const key = (value: Selection) => [value.siteId, value.collection, value.id, value.page, value.prefill].join('|')
const query = (value: Selection) => new URLSearchParams({ ...(value.siteId ? { siteId: value.siteId, collection: value.collection } : {}), page: String(value.page), ...(value.id ? { id: value.id } : {}) })

type Workspace = { sites: Site[]; models?: { slug: string; label: string }[]; fields?: Field[]; documents?: Data[]; totalPages?: number; resources?: EditorialResource[]; choices?: Record<string, Choice[]>; history?: Data[]; routes?: Data[]; inbound?: Data[]; migration?: { legacy_collection: string; legacy_id: string; legacy_state: string; legacy_version: string; provenance: Data } | null; templateAuthority?: boolean
  profiles?: PanelProfile<Field>[]
  /** HU-01: por qué no se puede ver ninguna página publicada del sitio (solo en Páginas). */
  publishedUnavailable?: string | null }
/** Profile fields of Páginas are edited by ProfileSelector/ProfileData, not as generic fields. */
const profileFieldNames = ['pageKind', 'profileDefinition', 'profileVersion', 'profileData']
/** Sections of the sectioned editor (Páginas, Categorías, Etiquetas). */
type SectionKey = 'general' | 'composition' | 'profile' | 'seo' | 'publication' | 'history'
const sectionTitles: Record<SectionKey, string> = { general: 'Información general', composition: 'Composición y componentes', profile: 'Datos especializados',
  seo: 'SEO y relaciones', publication: 'Publicación', history: 'Historial y dependencias' }
type LegacySection = 'content' | 'seo' | 'publication'

export function EditorialWorkspace() {
  // TER-43: the URL is the source of the navigable state (module, collection,
  // record, creation view, page and list filters); the active site is not.
  const params = useSearchParams()
  const location = useMemo(() => parseEditorialLocation(new URLSearchParams(params.toString())), [params])
  const moduleKey = location.modulo
  const editorialModule = modules[moduleKey]
  const sectioned = listed(moduleKey)
  const urlCollection = location.coleccion ?? editorialModule.models[0], urlId = location.id ?? '', urlPage = location.pagina, urlPrefill = location.padre ?? ''
  const listing = sectioned && !location.id && !location.vista
  const locationRef = useRef<EditorialLocation>(location)
  useEffect(() => { locationRef.current = location }, [location])
  const [workspace, setWorkspace] = useState<Workspace>({ sites: [] })
  const [selected, setSelected] = useState<Selection>({ siteId: '', collection: urlCollection, id: urlId, page: urlPage, prefill: urlPrefill })
  const [activeSite, setActiveSite] = useState<ActiveSite | null>(null)
  const { siteId, collection, id, page } = selected
  const [content, setContent] = useState<Data>({}), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false)
  const [pathCheck, setPathCheck] = useState(''), [choiceQuery, setChoiceQuery] = useState('')
  const [legacySection, setLegacySection] = useState<LegacySection>('content')
  const [section, setSection] = useState<{ record: string; value: SectionKey }>({ record: '', value: 'general' })
  const [saved, setSaved] = useState(snapshot({})), [loadedKey, setLoadedKey] = useState('')
  const [generation, setGeneration] = useState(0)
  const [pending, setPending] = useState<null | (() => void)>(null)
  // Listing state: sites (for capabilities) come with each listing response.
  const [listSites, setListSites] = useState<Site[] | null>(null), [listReady, setListReady] = useState(false)
  // Terms of the site for the parent field, the route preview and dependencies.
  const [terms, setTerms] = useState<{ key: string; rows: TermListRow[] } | null>(null)
  const operation = useRef(false), sequence = useRef(0), choiceSequence = useRef(0)
  const selectionRef = useRef(selected)
  const acknowledged = useRef<{ selection: Selection; version: string } | null>(null)
  const local = useRef<Data>({}), baseline = useRef(snapshot({}))
  const urlMatchesRecord = collection === urlCollection && id === urlId && selected.prefill === urlPrefill
  const desiredKey = key(selected), dirty = !listing && snapshot(content) !== saved, loading = !listing && (!urlMatchesRecord || loadedKey !== desiredKey)
  const resource = workspace.resources?.find(row => row.document_id === id)
  const sites = listing ? listSites ?? [] : workspace.sites
  const site = sites.find(site => site.site_id === siteId)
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
  useRecordTitle(!listing && !loading && typeof savedTitle === 'string' ? savedTitle : null)
  const updateContent = (next: Data) => { local.current = next; setContent(next) }
  const apply = useCallback((next: Workspace, value: Selection) => {
    const doc = next.documents?.find(doc => String(doc.id) === value.id)
    const data = doc ? Object.fromEntries((next.fields ?? []).map(field => [field.name, doc[field.name]]))
      // A subcategory created from the tree starts with its proposed parent.
      : value.prefill && (next.fields ?? []).some(field => field.name === 'parent') ? { parent: Number(value.prefill) } : {}
    local.current = data; baseline.current = snapshot(data)
    setWorkspace(next); setContent(data); setSaved(snapshot(data)); setLoadedKey(key(value)); setGeneration(previous => previous + 1)
  }, [])
  /** Canonical editorial URL of a selection; filters and settings section are kept. */
  const hrefFor = useCallback((value: Selection, vista: 'nuevo' | null) => editorialHref({ ...locationRef.current,
    coleccion: value.collection !== modules[locationRef.current.modulo].models[0] ? value.collection : null,
    id: value.id || null, vista: value.id ? null : vista, pagina: value.page, padre: value.prefill || null }), [])
  const navigate = useCallback((next: Selection, url?: { vista: 'nuevo' | null; replace?: boolean }) => {
    const current = selectionRef.current
    if (next.siteId !== current.siteId || next.collection !== current.collection || next.id !== current.id || next.prefill !== current.prefill) {
      // Another record (or the listing): the previous form state never leaks into it.
      if (next.siteId !== current.siteId) setWorkspace(previous => ({ sites: previous.sites, models: previous.models }))
      local.current = {}; baseline.current = snapshot({})
      // Listing routes do not fetch a form. Invalidate its key before a history
      // traversal can reopen the same record with the form already cleared.
      setLoadedKey('')
      setContent({}); setSaved(snapshot({})); setChoiceQuery('')
    }
    sequence.current++; choiceSequence.current++; selectionRef.current = next; acknowledged.current = null; setSelected(next); setNotice(''); setPathCheck(''); setError('')
    // Native history entries keep the router in sync without a server render.
    if (url) window.history[url.replace ? 'replaceState' : 'pushState'](null, '', hrefFor(next, url.vista))
  }, [hrefFor])
  const guard = useUnsavedChangesGuard({
    isDirty: () => !listing && snapshot(local.current) !== baseline.current,
    isBusy: () => operation.current,
    token: () => snapshot(local.current),
    onBlocked: proceed => setPending(() => proceed),
  })
  const protect = guard.request
  useEffect(() => {
    // Back/forward and links reach this point only after the unsaved-changes guard.
    const current = selectionRef.current
    if (current.collection === urlCollection && current.id === urlId && current.page === urlPage && current.prefill === urlPrefill) return
    navigate({ ...current, collection: urlCollection, id: urlId, page: urlPage, prefill: urlPrefill })
  }, [urlCollection, urlId, urlPage, urlPrefill, navigate])
  useEffect(() => {
    if (listing || !siteId || !urlMatchesRecord || loadedKey === desiredKey || key(selectionRef.current) !== desiredKey) return
    const controller = new AbortController(), token = ++sequence.current
    request('/api/editorial/workspace?' + query(selected), undefined, controller.signal).then(next => {
      if (!controller.signal.aborted && token === sequence.current) { apply(next, selected); setError('') }
    }).catch(error => {
      if (!controller.signal.aborted && token === sequence.current) {
        apply({ sites: [] }, selected)
        setError(error.message)
      }
    })
    return () => { controller.abort() }
  }, [listing, siteId, selected, loadedKey, desiredKey, urlMatchesRecord, apply])
  // Category and tag forms read the terms of the site (parent choices, route, dependencies).
  const termKey = !listing && siteId && (collection === 'categories' || collection === 'tags') ? `${siteId}|${collection}|${generation}` : ''
  useEffect(() => {
    if (!termKey) return
    const controller = new AbortController()
    request<{ terms: { rows: TermListRow[] } }>('/api/editorial/workspace?' + new URLSearchParams({ siteId, collection, mode: 'list' }), undefined, controller.signal)
      .then(body => setTerms({ key: termKey, rows: body.terms.rows }), () => { if (!controller.signal.aborted) setTerms({ key: termKey, rows: [] }) })
    return () => controller.abort()
  }, [termKey, siteId, collection])
  const termRows = terms && terms.key === termKey ? terms.rows : null
  useEffect(() => {
    const controller = new AbortController()
    request('/api/editorial/active-site', undefined, controller.signal).then((result: ActiveSite) => {
      if (controller.signal.aborted) return
      setActiveSite(result)
      // The record in the URL is kept: a reload reopens it on the active site.
      const active = result.active
      if (active && active !== selectionRef.current.siteId) protect(() => {
        if (!controller.signal.aborted) navigate({ ...selectionRef.current, siteId: active })
      })
    }).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => { controller.abort() }
  }, [navigate, protect])
  useEffect(() => {
    if (!siteId || !content.pathname || collection === 'pages') return
    let active = true
    const timer = setTimeout(() => {
      request('/api/editorial/workspace?' + new URLSearchParams({ siteId, pathname: String(content.pathname) })).then(result => {
        if (active) setPathCheck(result.error ?? (result.owner && (result.owner.document_id !== id || result.owner.collection !== collection) ? `En uso por ${label(result.owner.collection)} #${result.owner.document_id}` : `Ruta disponible: ${result.pathname}`))
      }).catch(error => { if (active) setPathCheck(error.message) })
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [siteId, content.pathname, id, collection])
  const onListLoaded = useCallback((next: unknown, ready: boolean) => {
    if (Array.isArray(next)) setListSites(next as Site[])
    else if (ready) setListSites([])
    setListReady(ready)
  }, [])
  const run = async (action: string, restoreVersion?: string): Promise<boolean> => {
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
      const result = await request(`/api/${collection}/editorial`, { action: effectiveAction, ...(effectiveAction === 'create' ? { siteId, content: local.current } : { id: ack?.selection.id ?? id, expectedVersion: ack?.version ?? resource?.version_id, ...(effectiveAction === 'edit' ? { content: local.current } : effectiveAction === 'restore' ? { version: restoreVersion } : {}) }) })
      // Retain acknowledged identity/version even if the following read fails.
      const nextSelection = { ...selected, id: String(result.id), prefill: '' }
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
      const next = await request('/api/editorial/workspace?' + query(value)); if (token === sequence.current) {
        apply(next, value); selectionRef.current = value; acknowledged.current = null; setSelected(value); setError('')
        if (value.id !== urlId) window.history.replaceState(null, '', hrefFor(value, null))
      } }
    catch (error) { if (token === sequence.current) setError((error as Error).message) }
    finally { operation.current = false; setBusy(false) }
  }

  const allFields = workspace.fields ?? []
  const readOnly = !editor || busy || loading
  const isRelation = (field: Field) => field.type === 'relationship' || ['contextualLinks', 'highlights', 'mediaReferences'].includes(field.name)
  const pages = collection === 'pages', taxonomy = collection === 'categories' || collection === 'tags'
  const isSeo = (field: Field) => ['seo', 'routeChange'].includes(field.name) ||
    collection === 'site-settings' && ['seoTitle', 'seoDescription', 'indexIntent'].includes(field.name) ||
    taxonomy && ['seoTitle', 'seoDescription', 'indexIntent'].includes(field.name)
  // Contenido heredado also holds registered extensions that no other module owns.
  const owned = Object.entries(modules).filter(([name]) => name !== 'heredado').flatMap(([, entry]) => entry.models)
  const moduleModels = (workspace.models ?? []).filter(model => moduleKey === 'heredado' ? !owned.includes(model.slug) : editorialModule.models.includes(model.slug))
  const siteName = activeSite?.sites.find(entry => entry.siteId === siteId)?.name ?? siteId
  const siteStates: Record<string, string> = { draft: 'borrador', active: 'activo', archived: 'archivado' }
  const summary = resource ? stateSummary(resource.state, Boolean(resource.has_publication)) : null
  const stateLabel = summary?.working ?? 'Nuevo'
  const fieldsOf = (fields: Field[], keySuffix: string) => <Fields key={`${keySuffix}-${generation}`} fields={fields} data={content} update={updateContent}
    choices={workspace.choices} readOnly={readOnly} collection={collection} />

  // Sectioned editor (Páginas, Categorías, Etiquetas).
  const profile = pages && workspace.profiles ? currentProfile(workspace.profiles, content) : undefined
  const hasProfileData = Boolean(profile && profile.fields.length > 0)
  const sections: SectionKey[] = pages ? ['general', 'composition', ...(hasProfileData ? ['profile' as const] : []), 'seo', 'publication', 'history'] : ['general', 'seo', 'publication', 'history']
  const activeSection = section.record === desiredKey && sections.includes(section.value) ? section.value : 'general'
  const generalNames = pages ? ['title', 'summary', 'body', 'slug', 'primaryCategory'] : ['title', 'slug', 'description', 'sortOrder', 'image']
  const generalFields = allFields.filter(field => generalNames.includes(field.name))
    .map(field => taxonomy && field.name === 'title' ? { ...field, label: 'Nombre' } : field)
    .sort((a, b) => generalNames.indexOf(a.name) - generalNames.indexOf(b.name))
  const handled = new Set([...generalNames, 'parent', 'pathname', 'sections', 'template', ...profileFieldNames])
  const seoFields = allFields.filter(field => !handled.has(field.name) && isSeo(field))
  const relationFields = allFields.filter(field => !handled.has(field.name) && !isSeo(field) && isRelation(field))
  const otherFields = allFields.filter(field => !handled.has(field.name) && !isSeo(field) && !isRelation(field))
  const sectionsField = pages ? allFields.find(field => field.name === 'sections') : undefined

  const sectionedEditor = <>
    <nav className="editorial-tabs" aria-label="Secciones editoriales">
      {sections.map(value => <button key={value} type="button" aria-pressed={activeSection === value} disabled={!siteId} onClick={() => setSection({ record: desiredKey, value })}>{sectionTitles[value]}</button>)}
    </nav>
    <form id="editorial-form" onSubmit={event => { event.preventDefault(); void run(id ? 'edit' : 'create') }}>
      <section className="editorial-card" hidden={activeSection !== 'general'} aria-labelledby="section-general">
        <h2 id="section-general">Información general</h2>
        <p className="editorial-card-description">{pages ? 'Título, resumen, contenido principal, slug, categoría principal y perfil de datos de la página.' : taxonomy && collection === 'categories'
          ? 'Nombre, categoría padre, slug, descripción, orden, imagen y ruta derivada de la categoría.' : 'Nombre, etiqueta superior, slug, descripción, orden e imagen.'}</p>
        <fieldset className="editorial-form-fields" disabled={readOnly}>
          {fieldsOf(generalFields.filter(field => field.name === 'title'), 'title')}
          {taxonomy && allFields.some(field => field.name === 'parent') && <ParentField terms={termRows} value={content.parent} self={id || null} slug={content.slug} title={content.title}
            collection={collection as 'categories' | 'tags'} readOnly={readOnly} onChange={parent => updateContent({ ...content, parent })} />}
          {fieldsOf(generalFields.filter(field => field.name !== 'title'), 'general')}
          {otherFields.length > 0 && fieldsOf(otherFields, 'other')}
          {taxonomy && <p className="editorial-hint">Estado editorial: <strong>{stateLabel}</strong>{summary?.published ? ` · ${summary.published}` : ''}.</p>}
          {pages && workspace.profiles && <ProfileSelector key={`profile-${generation}`} profiles={workspace.profiles} data={content} update={updateContent} readOnly={readOnly} />}
        </fieldset>
        {pages && <p className="editorial-hint" role="status" data-testid="derived-route">Ruta: <strong>{content.pathname ? String(content.pathname) : 'se generará al guardar'}</strong>. Se deriva de la categoría principal y del slug; no se edita manualmente.</p>}
      </section>
      {pages && <section className="editorial-card-group" hidden={activeSection !== 'composition'} aria-label="Composición y componentes">
        {sectionsField && <fieldset className="editorial-form-fields" disabled={readOnly}>
          <PageComposition key={`composition-${generation}`} data={content} update={updateContent} blocks={(sectionsField.blocks ?? []) as never} readOnly={readOnly}
            siteId={siteId} pageId={id} templateAuthority={workspace.templateAuthority === true}
            renderFields={(fields, row, update, prefix) => <Fields fields={fields as Field[]} data={row} update={update} choices={workspace.choices} readOnly={readOnly} collection={collection} prefix={prefix} />}
            renderFree={() => <Fields fields={[sectionsField]} data={content} update={updateContent} choices={workspace.choices} readOnly={readOnly} collection={collection} />} />
        </fieldset>}
      </section>}
      {pages && hasProfileData && workspace.profiles && <section className="editorial-card" hidden={activeSection !== 'profile'} aria-labelledby="section-profile">
        <h2 id="section-profile">Datos especializados</h2>
        <p className="editorial-card-description">Datos propios del perfil «{profile?.label}». Son obligatorios para enviar a revisión cuando así se indica; un borrador puede estar incompleto.</p>
        <fieldset className="editorial-form-fields" disabled={readOnly}>
          <ProfileData key={`profile-data-${generation}`} profiles={workspace.profiles} data={content} update={updateContent}
            renderFields={(fields, value, update) => <Fields fields={fields} data={value} update={update} choices={workspace.choices} readOnly={readOnly} collection={collection} prefix="profileData." />} />
        </fieldset>
      </section>}
      <div hidden={activeSection !== 'seo'}>
        <section className="editorial-card" aria-labelledby="section-seo"><h2 id="section-seo">SEO</h2><p className="editorial-card-description">Defina cómo se describe y encuentra este contenido. La intención de indexación no activa la indexación pública.</p>
          <fieldset className="editorial-form-fields" disabled={readOnly}>{fieldsOf(seoFields, 'seo')}</fieldset>
        </section>
        <section className="editorial-card" aria-labelledby="section-relations"><h2 id="section-relations">Relaciones</h2><p className="editorial-card-description">Vincule contenido existente de este mismo sitio. Las categorías secundarias y las etiquetas no generan rutas canónicas.</p>
          <label htmlFor="editorial-choices">Buscar relaciones por título</label><input id="editorial-choices" value={choiceQuery} onChange={event => setChoiceQuery(event.target.value)} />
          <button type="button" className="editorial-button" disabled={loading || busy} onClick={() => void searchChoices()}>Buscar contenidos relacionados</button>
          <fieldset className="editorial-form-fields" disabled={readOnly}>{fieldsOf(relationFields, 'relations')}</fieldset>
        </section>
      </div>
    </form>
    <div hidden={activeSection !== 'publication'}>
      <PublicationPanel resource={resource} dirty={dirty} loading={loading} busy={busy} can={action => can(action)} siteActive={site?.status === 'active'} run={action => void run(action)}>
        {pages && resource && <DraftDiagnosticsPanel key={`${siteId}:${id}:${resource.version_id}`} siteId={siteId} id={id} version={resource.version_id} editorialState={resource.state} dirty={dirty} />}
      </PublicationPanel>
    </div>
    <div hidden={activeSection !== 'history'}>
      <HistoryPanel history={workspace.history} routes={workspace.routes} inbound={workspace.inbound} category={collection === 'categories' && id ? { id, terms: termRows } : undefined}
        restore={pages && resource ? { currentVersion: resource.version_id, busy, onRestore: version => run('restore', version),
          blocked: restoreBlocked({ allowed: can('edit'), state: resource.state, dirty, archived: site?.status === 'archived' }) } : undefined} />
    </div>
  </>

  const settingsEditor = <SettingsEditor key={`${siteId}|${id}|${location.seccion}`} section={location.seccion ?? 'identidad'}
    fields={allFields} data={content} update={updateContent} choices={workspace.choices} readOnly={readOnly} busy={busy || loading} generation={generation}
    onSection={seccion => {
      // The same complete draft stays mounted in this workspace; switching its
      // field view never fetches or replaces it and needs no discard decision.
      window.history.pushState(null, '', editorialHref({ ...location, seccion }))
    }} onSave={() => void run(id ? 'edit' : 'create')}
    relatedSearch={<>
      <label htmlFor="editorial-choices">Buscar relaciones por título</label><input id="editorial-choices" value={choiceQuery} onChange={event => setChoiceQuery(event.target.value)} />
      <button type="button" className="editorial-button" disabled={busy || loading} onClick={() => void searchChoices()}>Buscar contenidos relacionados</button>
    </>}
    publication={<PublicationPanel resource={resource} dirty={dirty} loading={loading} busy={busy} can={action => can(action)} siteActive={site?.status === 'active'} run={action => void run(action)} />}
    history={<HistoryPanel history={workspace.history} routes={workspace.routes} inbound={workspace.inbound} />} />

  // Previous layout, kept for Contenido heredado.
  const derivedRoute = pages
  const mainFields = allFields.filter(field => !isSeo(field) && !isRelation(field) && !(derivedRoute && field.name === 'pathname'))
  const legacyEditor = <>
    <nav className="editorial-tabs" aria-label="Secciones editoriales">
      {([['content', 'Contenido'], ['seo', 'SEO y relaciones'], ['publication', 'Publicación']] as const).map(([value, name]) =>
        <button key={value} type="button" aria-pressed={legacySection === value} disabled={!siteId} onClick={() => setLegacySection(value)}>{name}</button>)}
    </nav>
    <form id="editorial-form" onSubmit={event => { event.preventDefault(); void run(id ? 'edit' : 'create') }}>
      <section className="editorial-card" hidden={legacySection !== 'content'}><h2>Contenido de la versión</h2><p className="editorial-card-description">Escriba y organice la información principal de esta pieza.</p>
        <fieldset className="editorial-form-fields" disabled={readOnly}>{fieldsOf(mainFields, 'content')}</fieldset>
        {allFields.some(field => field.name === 'pathname') && <p className="editorial-hint" role="status">{content.pathname ? pathCheck : 'Introduzca una ruta relativa; el dominio está pendiente de aprobación.'}</p>}
      </section>
      <div hidden={legacySection !== 'seo'}>
        <section className="editorial-card"><h2>SEO y ruta</h2><p className="editorial-card-description">Defina cómo se describe y encuentra este contenido.</p>
          <fieldset className="editorial-form-fields" disabled={readOnly}>{fieldsOf(allFields.filter(isSeo), 'seo')}</fieldset>
        </section>
        <section className="editorial-card"><h2>Relaciones</h2><p className="editorial-card-description">Vincule contenido existente de este mismo sitio.</p>
          <label htmlFor="editorial-choices">Buscar relaciones por título</label><input id="editorial-choices" value={choiceQuery} onChange={event => setChoiceQuery(event.target.value)} />
          <button type="button" className="editorial-button" onClick={() => void searchChoices()}>Buscar contenidos relacionados</button>
          <fieldset className="editorial-form-fields" disabled={readOnly}>{fieldsOf(allFields.filter(field => isRelation(field)), 'relations')}</fieldset>
        </section>
      </div>
    </form>
    <div hidden={legacySection !== 'publication'}>
      <PublicationPanel resource={resource} dirty={dirty} loading={loading} busy={busy} can={action => can(action)} siteActive={site?.status === 'active'} run={action => void run(action)} />
    </div>
  </>
  const legacyAside = <aside className="editorial-aside">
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
    {siteId && moduleKey !== 'ajustes' && <div className="editorial-card editorial-activity">
      <details><summary>Enlaces potencialmente afectados <span>{workspace.inbound?.length ?? 0}</span></summary><ul>{workspace.inbound?.map((link, at) => <li key={at}>{String(link.collection)} #{String(link.document_id)} · {String(link.slot)} · {String(link.field_path)}</li>)}</ul></details>
      <details><summary>Historial de decisiones y rutas</summary><ul>{workspace.history?.map((event, at) => <li key={at}>{decisionSummary(event)}</li>)}</ul><ul>{workspace.routes?.map((event, at) => <li key={at}>{String(event.occurred_at)}: {String(event.old_pathname ?? 'nueva')} → {String(event.pathname)}{event.content_hash ? ` · SHA-256 ${event.content_hash}` : ''} · {String(event.decision ?? '')} · {String(event.reason ?? '')} · {String(event.note ?? '')}</li>)}</ul></details>
    </div>}
  </aside>

  // HU-01 (RF-04): la versión publicada se ve junto al formulario. Solo hay panel
  // si la página tiene publicación; sin URL se explica el motivo en su lugar.
  const publishedPathname = pages && typeof resource?.published_pathname === 'string' ? resource.published_pathname : null
  const publishedUrl = pages && typeof resource?.published_url === 'string' ? resource.published_url : null
  const publishedTitle = typeof savedTitle === 'string' && savedTitle ? savedTitle : `Página #${id}`
  // HU-04 (RF-12): vista previa del borrador guardado; solo requiere la web registrada del sitio.
  const previewHref = pages && resource && site?.status !== 'archived' && previewAvailable(workspace.publishedUnavailable) ? previewLinkHref(siteId, id, resource.version_id) : null
  const panelShown = Boolean(publishedUrl || previewHref)
  const publishedMissing = publishedPathname ? publishedReason({ url: publishedUrl, pathname: publishedPathname, unavailable: workspace.publishedUnavailable }) : null

  const canCreateHere = listing && Boolean(site && site.status !== 'archived' && (site.capabilities.includes('pages.create') || moduleKey === 'categorias' && site.capabilities.includes('categories.manage')))
  const canEditHere = listing && Boolean(site && site.status !== 'archived' && site.capabilities.includes(pageCapabilities.edit))
  const termCollection = collection === 'tags' ? 'tags' : 'categories'
  const ready = listing ? listReady && urlMatchesRecord : !loading

  return <main className="editorial-workspace" data-testid="editorial-workspace" data-ready={String(ready)} data-view={listing ? 'list' : 'record'}
    data-site-id={siteId} data-document-id={id} data-collection={collection}>
    <header className="editorial-header">
      <div><p className="editorial-eyebrow">{editorialModule.eyebrow}</p><h1>{editorialModule.title}</h1><p>{siteId ? `Sitio activo: ${siteName}${site ? ` (${siteStates[site.status] ?? site.status})` : ''}. ` : ''}Una pieza, una ruta canónica por sitio.</p></div>
      {siteId && !listing && <div className="editorial-header-actions">
        <button type="button" className="editorial-button" disabled={busy} onClick={() => protect(() => void reload())}>Recargar versión guardada</button>
        <button type="submit" form="editorial-form" className="editorial-button editorial-button--primary" disabled={!editor || busy || loading}>Guardar borrador</button>
      </div>}
    </header>
    {moduleKey === 'categorias' && siteId && <nav className="editorial-subnav" aria-label="Tipo de clasificación">
      {(['categories', 'tags'] as const).map(model => <a key={model} href={editorialHref({ modulo: 'categorias', coleccion: model === 'tags' ? 'tags' : null })}
        aria-current={termCollection === model && listing ? 'page' : undefined} onClick={event => { if (!listing) { event.preventDefault(); const href = event.currentTarget.getAttribute('href') ?? ''; protect(() => window.history.pushState(null, '', href)) } else followLink(event) }}>
        {model === 'tags' ? 'Etiquetas' : 'Categorías'}</a>)}
    </nav>}
    {!listing && <div className="editorial-status" aria-label="Estado del documento">
      <span className="status-pill"><i /> Estado: {stateLabel}</span>
      <span className="status-pill">Versión: {resource?.version_id ?? 'sin guardar'}</span>
      {allFields.some(field => field.name === 'pathname') && <span className="status-pill">Ruta publicada: {resource?.published_pathname ?? 'ninguna'}</span>}
      {summary?.published && <span className="status-pill">{summary.published}</span>}
      {dirty && <span className="status-pill status-pill--dirty">Cambios sin guardar</span>}
    </div>}
    {error && <p className="editorial-message editorial-message--error" role="alert">{error}</p>}
    {notice && <p className="editorial-message" role="status">{notice}</p>}
    {!listing && workspace.migration && <p className="editorial-message" data-testid="migration-provenance">
      Procedencia: {workspace.migration.legacy_collection} #{workspace.migration.legacy_id}, versión {workspace.migration.legacy_version},
      estado anterior {workspace.migration.legacy_state}. {String(workspace.migration.provenance.reason ?? 'Consulte la evidencia histórica conservada.')}
    </p>}
    {!listing && loading && siteId && <p className="editorial-muted" role="status">Cargando la versión del servidor…</p>}
    {missing && <p className="editorial-message editorial-message--error" role="alert" data-testid="editorial-missing">El registro solicitado no existe en el sitio activo o su cuenta no tiene acceso a él. Vuelva al listado para continuar.</p>}
    {!siteId ? <section className="editorial-card editorial-welcome"><span className="editorial-welcome-icon">✦</span><h2>Seleccione el sitio activo</h2><p>Elija en la cabecera, junto a su perfil, el sitio en el que desea crear, revisar o publicar contenido.</p></section>
      : listing ? (moduleKey === 'paginas'
        ? <PageListing siteId={siteId} location={location} canCreate={canCreateHere} canEdit={canEditHere} onLoaded={onListLoaded} />
        : <TermListing siteId={siteId} collection={termCollection} location={location} canCreate={canCreateHere} onLoaded={onListLoaded} />)
        : sectioned ? !loading && !missing && workspace.fields && <>
          {publishedMissing && <p className="editorial-hint" data-testid="published-panel-unavailable">La página publicada no se puede mostrar aquí: {
            publishedMissing.scope === 'site' ? publishedSiteReason(workspace.publishedUnavailable) : 'la web del sitio no sirve páginas en esta ruta.'}</p>}
          <div className={panelShown ? 'editorial-with-published' : undefined}>
            <div className="editorial-main">{sectionedEditor}</div>
            {panelShown && <PublishedPagePanel key={`${id}|${publishedUrl ?? ''}`} title={publishedTitle} url={publishedUrl} previewHref={previewHref} version={resource?.version_id ?? null} dirty={dirty} />}
          </div>
        </>
          : <div className="editorial-layout"><div className="editorial-main">{moduleKey === 'ajustes' ? !loading && !missing && workspace.fields && settingsEditor : legacyEditor}</div>{legacyAside}</div>}
    <UnsavedChangesDialog open={pending !== null} busy={busy} saveDisabled={!editor || loading} onStay={() => setPending(null)}
      onSave={async () => { const next = pending; if (await run(id ? 'edit' : 'create')) { setPending(null); next?.() } }}
      onDiscard={() => { const next = pending; setPending(null); next?.() }} />
  </main>
}

export type { EditorialAction }
