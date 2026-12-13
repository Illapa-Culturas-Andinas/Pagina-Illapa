import { APIError, type CollectionSlug, type Field, type PayloadRequest } from 'payload'
import { isRetiredField, isTaxonomy } from '../collections/content/fields.ts'
import { isTermCollection, listingSearch, listPages, listTerms, pageListQuery } from './listing.ts'
import { frontendUnavailable, publishedPageUrl, readSiteFrontend } from './publishedUrl.ts'
import { preauthenticate, requireEditorialIdentity } from './authority.ts'
import { editorialUnavailable, requireEditorialCapability } from '../access/permissions.ts'
import { normalizePathname } from '../routing/pathname.ts'
import { accessibleSites, activeSiteKey } from './activeSite.ts'
import { siteProfiles } from '../profiles/resolve.ts'
import { clientProfile } from '../profiles/client.ts'
import type { lockAuthority } from './authority.ts'

export type MediaKind = 'image' | 'document'

export type ClientBlock = {
  slug: string
  label: string
  description?: string
  fields: ClientField[]
}

export type ClientField = {
  pageProfile?: string
  settingsLinkPart?: 'kind' | 'target' | 'external'
  name?: string
  type: string
  required: boolean
  label?: string
  description?: string
  fields?: ClientField[]
  blocks?: ClientBlock[]
  defaultValue?: boolean
  step?: 1 | 'any'
  min?: number
  max?: number
  options?: (string | { label: string; value: string })[]
  relationTo?: string | string[]
  hasMany?: boolean
  mediaKind?: MediaKind
  approvedMedia?: boolean
  mediaUsageField?: 'usage'
}

export type MediaChoice = {
  id: number
  title: string
  label: string
  description?: string
  kind: MediaKind
  state: string
}

/** Accept only plain non-empty strings so functions or custom components never cross JSON. */
function safeText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed ? trimmed : undefined
}

function safeSelectOptions(options: readonly (string | { label: unknown; value: string })[]) {
  return options.map(option => {
    if (typeof option === 'string') return option
    return { label: safeText(option.label) ?? option.value, value: option.value }
  })
}

export function serializeMediaChoice(row: {
  id: number
  title: string
  alt?: string | null
  kind: MediaKind
  state: string
}): MediaChoice {
  const title = safeText(row.title) ?? `#${row.id}`
  const description = safeText(row.alt)
  return {
    id: row.id,
    title,
    label: title,
    ...(description ? { description } : {}),
    kind: row.kind,
    state: row.state,
  }
}

export function assertSameOrigin(req: PayloadRequest) {
  const origin = req.headers.get('origin')
  // Next may normalize req.url to its internal hostname (e.g. localhost while
  // the browser uses 127.0.0.1). Host is the actual browser request authority;
  // browsers cannot override it or Origin. Do not trust forwarded host headers.
  if (origin) {
    let allowed = false
    try { const parsed = new URL(origin); allowed = ['http:', 'https:'].includes(parsed.protocol) && parsed.host === req.headers.get('host') } catch { /* fail closed */ }
    if (!allowed) throw new APIError('Origen no permitido', 403)
  }
}

export function clientField(field: Field): ClientField {
  const label = 'label' in field ? safeText(field.label) : undefined
  const description = 'admin' in field && field.admin && 'description' in field.admin ? safeText(field.admin.description) : undefined
  const mediaKind = field.type === 'relationship' && field.relationTo === 'media' &&
    (field.custom?.illapaMediaKind === 'image' || field.custom?.illapaMediaKind === 'document')
    ? field.custom.illapaMediaKind
    : undefined
  const settingsLinkPart = field.custom?.illapaSettingsLinkPart
  return {
    ...(settingsLinkPart === 'kind' || settingsLinkPart === 'target' || settingsLinkPart === 'external' ? { settingsLinkPart } : {}),
    ...('name' in field ? { name: field.name } : {}),
    type: field.type,
    required: 'required' in field && Boolean(field.required),
    ...(label ? { label } : {}),
    ...(description ? { description } : {}),
    ...('fields' in field ? { fields: field.fields.map(clientField) } : {}),
    ...(field.type === 'array' && field.custom?.illapaMediaUsageField === 'usage' ? { mediaUsageField: 'usage' as const } : {}),
    ...(field.type === 'blocks' ? {
      blocks: field.blocks.map(block => {
        const blockDescription = safeText(
          (block.admin && 'description' in block.admin ? block.admin.description : undefined)
          ?? (block.admin?.custom && 'description' in block.admin.custom ? block.admin.custom.description : undefined)
          ?? (block.custom && 'description' in block.custom ? block.custom.description : undefined),
        )
        return {
          slug: block.slug,
          label: safeText(block.labels?.singular) ?? block.slug,
          ...(blockDescription ? { description: blockDescription } : {}),
          fields: block.fields.map(clientField),
        }
      }),
    } : {}),
    ...(field.type === 'checkbox' && typeof field.defaultValue === 'boolean' ? { defaultValue: field.defaultValue } : {}),
    ...(field.type === 'number' ? { step: field.custom?.illapaDecimal === true ? 'any' as const : 1 as const, min: field.min, max: field.max } : {}),
    ...(field.type === 'select' ? { options: safeSelectOptions(field.options) } : {}),
    ...(field.type === 'relationship' ? {
      relationTo: field.relationTo,
      hasMany: field.hasMany,
      ...(mediaKind ? { mediaKind } : {}),
      ...(field.relationTo === 'media' && field.custom?.illapaApprovedMedia === true ? { approvedMedia: true } : {}),
    } : {}),
  }
}

async function mediaChoices(req: PayloadRequest, site: number, query: string, taxonomy: boolean): Promise<MediaChoice[]> {
  const media = await req.payload.db.pool.query<{
    id: number
    title: string
    alt: string | null
    kind: MediaKind
    state: string
  }>(`SELECT m.id,l.title,l.alt,m.kind,m.state FROM available_media m JOIN sites s ON s.id=m.site_id
    JOIN media_locales l ON l._parent_id=m.id AND l._locale::text=s.primary_locale::text
    WHERE m.site_id=$1 AND s.status<>'archived' AND m.state IN ('draft','in-review','approved','published')
      AND (NOT $3 OR (m.kind='image' AND m.state IN ('approved','published')))
      AND l.title ILIKE $2 ORDER BY l.title,m.id LIMIT 100`, [site, '%' + query + '%', taxonomy])
  return media.rows.map(serializeMediaChoice)
}

type Model = { slug: CollectionSlug; label: string; fields: Field[]; searchable: boolean }

/** Only collections registered by trusted server configuration enter the workspace. */
function workspaceModels(req: PayloadRequest): Model[] {
  return Object.values(req.payload.collections).flatMap(({ config }) => {
    const policy = config.custom?.illapaEditorial
    if (!policy || policy.workspace?.enabled !== true || !Array.isArray(policy.contentFields)) return []
    // Retired fields keep historical evidence only; they are never projected.
    const fields = config.fields.filter((field): field is Field => 'name' in field && policy.contentFields.includes(field.name) && !isRetiredField(field))
    return [{ slug: config.slug as CollectionSlug, label: policy.workspace.label, fields,
      searchable: fields.some(field => 'name' in field && field.name === 'title') }]
  })
}

export async function workspace(req: PayloadRequest) {
  await preauthenticate(req)
  const user = requireEditorialIdentity(req)
  const params = new URL(req.url || '', 'http://localhost').searchParams
  const sites = (await accessibleSites(req, true)).map(site => ({ ...site, site_id: site.siteId, primary_locale: site.primaryLocale }))
  const models = workspaceModels(req)
  const catalog = models.map(({ slug, label }) => ({ slug, label }))
  const site = sites.find(row => row.site_id === params.get('siteId'))
  // ADR-007 §2.2: with an active site preference, only that site is served.
  const preference = activeSiteKey(req.headers?.get?.('cookie'))
  if (site && preference && (site.site_id !== preference || site.status === 'archived')) throw new APIError('El sitio solicitado no es el sitio activo. Seleccione el sitio en la cabecera.', 409)
  if (params.has('siteId') && !site) throw editorialUnavailable()
  if (!site) return Response.json({ sites, models: catalog })
  if (params.get('mode') === 'withdrawals') {
    if (!site.capabilities.includes('media.read')) throw editorialUnavailable()
    const audit = await req.payload.db.pool.query(`SELECT w.media_id,w.reason,w.actor_id,w.occurred_at
      FROM media_withdrawals w JOIN media m ON m.id=w.media_id
      WHERE m.site_id=$1 ORDER BY w.occurred_at DESC LIMIT 1000`, [site.id])
    return Response.json({ withdrawals: audit.rows })
  }
  const collection = params.get('collection') ?? 'pages'
  await requireEditorialCapability(req, site.id, collection, 'read')
  const settings = collection === 'site-settings'
  const taxonomy = isTaxonomy(params.get('collection') ?? '')
  if (params.get('mode') === 'choices') {
    const query = (params.get('q') ?? '').slice(0, 100)
    const choices: Record<string, unknown> = { media: site.capabilities.includes('media.read') ? await mediaChoices(req, site.id, query, taxonomy) : [] }
    for (const model of models.filter(model => model.searchable)) {
      const type = model.slug
      const result = await req.payload.find({ collection: type, req, overrideAccess: false, depth: 0, draft: !settings,
        where: { and: [{ site: { equals: site.id } }, { title: { contains: query } }, ...(settings ? [{ _status: { equals: 'published' } }] : [])] }, limit: 100, sort: 'title' })
      choices[type] = result.docs.map(doc => ({ id: doc.id, title: Reflect.get(doc, 'title'), ...(type === 'pages' ? { pageKind: Reflect.get(doc, 'pageKind') } : {}) }))
    }
    return Response.json({ choices })
  }
  if (params.has('pathname')) {
    let pathname: string
    try { pathname = normalizePathname(params.get('pathname')) } catch (error) { return Response.json({ error: (error as Error).message }) }
    const claim = await req.payload.db.pool.query('SELECT collection, document_id, state FROM route_claims WHERE site_id=$1 AND pathname=$2', [site.id, pathname])
    return Response.json({ pathname, owner: claim.rows[0] ?? null })
  }
  const model = models.find(model => model.slug === collection)
  if (!model) throw new APIError('Editorial collection unavailable', 400)
  // Listings of the Pages and Categories modules: working versions of this site
  // only, one query per listing (editorial/listing.ts).
  const query = <T>(text: string, values: unknown[]) => req.payload.db.pool.query(text, values) as unknown as Promise<{ rows: T[] }>
  if (params.get('mode') === 'list') {
    if (collection === 'pages') {
      const [pages, categories] = await Promise.all([listPages(query, site.id, pageListQuery(params)), listTerms(query, site.id, 'categories')])
      return Response.json({ sites, list: pages, categories: categories.rows.map(({ id, title, slug, parent }) => ({ id, title, slug, parent })) })
    }
    if (isTermCollection(collection)) return Response.json({ sites, terms: await listTerms(query, site.id, collection, listingSearch(params)) })
    throw new APIError('Listing unavailable for this collection', 400)
  }
  const retiredFields = new Set(req.payload.collections[collection as CollectionSlug].config.fields
    .flatMap(field => 'name' in field && isRetiredField(field) ? [field.name] : []))
  const project = (doc: Record<string, unknown>) => retiredFields.size ? Object.fromEntries(Object.entries(doc).filter(([key]) => !retiredFields.has(key))) : doc
  const documents = await req.payload.find({ collection: collection as CollectionSlug, req, overrideAccess: false, depth: 0, draft: true,
    where: { site: { equals: site.id } }, limit: 100, page: Math.max(1, Math.min(100000, Number(params.get('page')) || 1)),
    sort: taxonomy ? ['sortOrder', 'title', 'id'] : '-updatedAt' })
  // A selected document can move off this page after another author's update.
  // Resolve it explicitly with ordinary access, never replace it with an empty form.
  const selectedId = params.get('id')
  if (selectedId && !documents.docs.some(doc => String(doc.id) === selectedId)) {
    const selected = await req.payload.find({ collection: collection as CollectionSlug, req, overrideAccess: false, depth: 0, draft: true,
      where: { and: [{ site: { equals: site.id } }, { id: { equals: selectedId } }] }, limit: 1 })
    if (!selected.docs[0]) throw new APIError('Documento no disponible en este sitio', 404)
    documents.docs.push(selected.docs[0])
  }
  const resources = await req.payload.db.pool.query(`SELECT r.*, c.pathname AS published_pathname,
      (r.state = 'published' OR c.pathname IS NOT NULL OR EXISTS (
        SELECT 1 FROM taxonomy_slug_claims t
        WHERE t.site_id = r.site_id AND t.collection = r.collection AND t.document_id = r.document_id AND t.published
      )) AS has_publication,
      (illapa_is_administrator($4) OR r.collection = 'pages' AND illapa_direct_policy(r.site_id, r.collection,
        illapa_page_profile(r.document_id, r.version_id)) IS NOT NULL) AS direct_allowed
    FROM editorial_resources r
    LEFT JOIN route_claims c ON c.site_id=r.site_id AND c.collection=r.collection AND c.document_id=r.document_id AND c.state='published'
    WHERE r.site_id=$1 AND r.collection=$2 AND r.document_id = ANY($3::text[])`, [site.id, collection, documents.docs.map(doc => String(doc.id)), user])
  // HU-01 (RF-04): el editor de Páginas muestra la versión publicada junto al
  // formulario; el servidor compone su URL en la web del sitio.
  const frontend = collection === 'pages' ? await readSiteFrontend(query, site.id) : null
  const published = frontend ? {
    publishedUnavailable: frontendUnavailable(frontend),
    resources: resources.rows.map(row => ({ ...row, published_url: publishedPageUrl(frontend, row.published_pathname as string | null) })),
  } : { resources: resources.rows }
  const choices: Record<string, unknown> = { media: site.capabilities.includes('media.read') ? await mediaChoices(req, site.id, '', taxonomy) : [] }
  for (const model of models.filter(model => model.searchable)) {
    const type = model.slug
    const result = await req.payload.find({ collection: type, req, overrideAccess: false, depth: 0, draft: !settings,
      where: { site: { equals: site.id }, ...(settings ? { _status: { equals: 'published' } } : {}) }, limit: 100, sort: 'title' })
    choices[type] = result.docs.map(doc => ({ id: doc.id, title: Reflect.get(doc, 'title'), ...(type === 'pages' ? { pageKind: Reflect.get(doc, 'pageKind') } : {}) }))
  }
  const id = params.get('id')
  const migration = collection === 'pages' && id ? (await req.payload.db.pool.query(`SELECT legacy_collection, legacy_id,
    legacy_state, legacy_version, provenance FROM legacy_content_map WHERE site_id=$1 AND page_id=$2 AND state <> 'rolled-back'`, [site.id, id])).rows[0] ?? null : null
  const history = id ? await req.payload.db.pool.query(`SELECT e.policy_id, p.revision::integer AS policy_revision, p.reviewers::integer AS required_reviewers, p.independent_publisher, p.extra_reviewer_role, p.review_only, e.action, e.publication_mode, e.actor_id, u.email AS actor_email, e.version_id, e.occurred_at, e.previous_slug, e.next_slug, rs.source_version_id AS restored_from FROM editorial_events e LEFT JOIN editorial_policies p ON p.id=e.policy_id
    LEFT JOIN editorial_restorations rs ON e.action='edit' AND rs.collection=e.collection AND rs.document_id=e.document_id AND rs.version_id=e.version_id
    LEFT JOIN users u ON u.id=e.actor_id
    JOIN editorial_resources r ON r.collection=e.collection AND r.document_id=e.document_id
    WHERE r.site_id=$1 AND e.collection=$2 AND e.document_id=$3 ORDER BY e.id DESC LIMIT 100`, [site.id, collection, id]) : { rows: [] }
  const routes = id ? await req.payload.db.pool.query('SELECT * FROM route_events WHERE site_id=$1 AND collection=$2 AND document_id=$3 ORDER BY id DESC LIMIT 100', [site.id, collection, id]) : { rows: [] }
  const inbound = id ? await req.payload.db.pool.query(`SELECT l.* FROM content_links l JOIN editorial_resources r ON r.collection=l.collection AND r.document_id=l.document_id
    WHERE r.site_id=$1 AND l.target_collection=$2 AND l.target_id=$3`, [site.id, collection, id]) : { rows: [] }
  // TER-46/47: only a hint for showing global actions (promotion, derivation);
  // the templates command decides with the authority re-read under its lock.
  const authority = collection === 'pages' ? await req.payload.db.pool.query(`SELECT 1
    WHERE illapa_has_global_capability($1, 'templates.manage')`, [user]) : { rows: [] }
  // ADR-007 §2.4: the Pages editor administers the specialised data of each
  // profile, chosen on the page itself. Schema metadata only.
  const profileContext = collection === 'pages' ? {
    profiles: (await siteProfiles(req.payload.db.drizzle as unknown as Awaited<ReturnType<typeof lockAuthority>>, site.id,
      documents.docs.flatMap(doc => typeof Reflect.get(doc, 'profileDefinition') === 'number' ? [Reflect.get(doc, 'profileDefinition') as number] : []))).map(clientProfile),
  } : {}
  return Response.json({ sites, models: catalog, documents: documents.docs.map(doc => project(doc as unknown as Record<string, unknown>)), totalDocuments: documents.totalDocs, totalPages: documents.totalPages, ...published, choices,
    fields: model.fields.map(clientField), history: history.rows, routes: routes.rows, inbound: inbound.rows, migration, templateAuthority: authority.rows.length > 0, ...profileContext })
}
