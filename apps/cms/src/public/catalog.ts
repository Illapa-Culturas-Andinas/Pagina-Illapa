import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { fingerprint } from '../editorial/workflow'
import { PublicReadError, type parseListingQuery } from './query'
import { getPublicProjection, id, record } from './projections'
import { publicSnapshot, type PublicContext } from './snapshot'
import { availableMedia, hasRequiredMedia, projectRoute, publicationFields, requiredMedia } from './v1'
import { isPublicListingV1, isPublicSettingsV1, type TermModel } from './catalog-contract'

type ListingQuery = ReturnType<typeof parseListingQuery>
type Evidence = { document_id: string; version_id: string; content_hash: string }

async function activeSite(ctx: PublicContext, siteId: string) {
  const { rows: [site] } = await ctx.db.execute<{ id: number; locale: string }>(sql`
    SELECT id,primary_locale::text AS locale FROM sites WHERE site_id=${siteId} AND status='active' FOR SHARE`)
  if (!site) throw new PublicReadError(404)
  return site
}

// The working revision advances on edit. Only a publish event identifies the approved native snapshot.
async function publishedSnapshot(ctx: PublicContext, site: number, collection: TermModel | 'site-settings', document: string) {
  await ctx.checkBudget()
  const { rows: [proof] } = await ctx.db.execute<Evidence>(sql`
    SELECT e.document_id,e.version_id,r.content_hash FROM
      (SELECT document_id,version_id FROM editorial_events WHERE collection=${collection}
       AND document_id=${document} AND action='publish' ORDER BY id DESC LIMIT 1) e
    JOIN editorial_revisions r ON r.collection=${collection} AND r.document_id=e.document_id
      AND r.version_id=e.version_id AND r.site_id=${site}`)
  if (!proof) throw new PublicReadError(503)
  const { docs: [revision] } = await ctx.payload.findVersions({ collection, req: ctx.req, overrideAccess: true,
    where: { id: { equals: proof.version_id }, parent: { equals: document } }, limit: 1, depth: 0 })
  const data = revision?.version
  const fields = ctx.payload.collections[collection].config.custom?.illapaEditorial?.contentFields
  if (!record(data) || !Array.isArray(fields) || !fields.length || id(data.site) !== String(site) ||
    fingerprint(data, fields, site, collection !== 'site-settings') !== proof.content_hash) throw new PublicReadError(503)
  return data
}

async function terms(ctx: PublicContext, site: number, model: TermModel, offset: number, limit: number, slug?: string) {
  await ctx.checkBudget()
  const table = model === 'tags' ? sql`tags` : sql`categories`
  const { rows } = await ctx.db.execute<{ document_id: string; slug: string }>(sql`
    SELECT c.document_id,c.slug FROM taxonomy_slug_claims c JOIN ${table} t
      ON t.id::text=c.document_id AND t.slug=c.slug AND t.site_id=c.site_id AND t._status='published'
    WHERE c.site_id=${site} AND c.collection=${model} AND c.published
      ${slug ? sql`AND c.slug=${slug}` : sql``}
    ORDER BY c.slug COLLATE "C" LIMIT ${limit} OFFSET ${offset}`)
  const items = []
  for (const row of rows) {
    await ctx.checkBudget()
    const version = await publishedSnapshot(ctx, site, model, row.document_id)
    if (row.slug !== version.slug || typeof version.title !== 'string') throw new PublicReadError(503)
    items.push({ document: row.document_id, slug: row.slug, title: version.title })
  }
  return items
}

async function visibleRoute(ctx: PublicContext, siteId: string, pathname: string) {
  try { return await projectRoute(ctx, siteId, pathname) }
  catch (error) {
    if (error instanceof PublicReadError && error.status === 404) return null
    throw error
  }
}

type RouteCandidate = { pathname: string; document_id: string; version_id: string | null; content_hash: string | null }

// Check exact approved versions and effective media once per SQL batch. Full DTO
// projection is needed only for returned items, never for skipped page positions.
async function availableRoutes(ctx: PublicContext, site: number, model: Exclude<ListingQuery['model'], TermModel>, rows: RouteCandidate[]) {
  if (!rows.length) return new Set<string>()
  await ctx.checkBudget()
  if (rows.some(row => !row.version_id || !row.content_hash)) throw new PublicReadError(503)
  const versions = await ctx.payload.findVersions({ collection: model, req: ctx.req, overrideAccess: true,
    where: { id: { in: rows.map(row => row.version_id!) } }, limit: rows.length, pagination: false, depth: 0 })
  const byVersion = new Map(versions.docs.map(version => [String(version.id), version]))
  const fields = publicationFields(ctx.payload, model)
  const projection = getPublicProjection(model)
  if (!projection) throw new PublicReadError(503)
  const candidates = rows.map(row => {
    const native = byVersion.get(row.version_id!)
    const snapshot = native?.version
    if (!record(snapshot) || String(native?.parent) !== row.document_id || id(snapshot.site) !== String(site) ||
      snapshot.pathname !== row.pathname || fingerprint(snapshot, fields, site) !== row.content_hash) throw new PublicReadError(503)
    const media = requiredMedia(snapshot, projection.sections?.(snapshot) ?? [])
    return { pathname: row.pathname, media }
  })
  const media = await availableMedia(ctx.db, site, [...new Set(candidates.flatMap(candidate => candidate.media.ids))])
  return new Set(candidates.filter(candidate => hasRequiredMedia(candidate.media, media)).map(candidate => candidate.pathname))
}

export function readListing(payload: Payload, query: ListingQuery) {
  return publicSnapshot(payload, async ctx => {
    const { siteId, model, page, limit } = query
    const { id: site } = await activeSite(ctx, siteId)
    const offset = (page - 1) * limit
    const items = []
    let more = false
    if (model === 'categories' || model === 'tags') {
      const rows = await terms(ctx, site, model, offset, limit + 1)
      more = rows.length > limit
      items.push(...rows.slice(0, limit).map(({ slug, title }) => ({ slug, title })))
    } else {
      const filters = []
      for (const [kind, slug] of [['categories', query.category], ['tags', query.tag]] as const) {
        if (!slug) continue
        const [term] = await terms(ctx, site, kind, 0, 1, slug)
        filters.push(term ? sql`AND EXISTS (SELECT 1 FROM content_links l WHERE l.collection=c.collection
          AND l.document_id=c.document_id AND l.slot='published' AND l.target_collection=${kind}
          AND l.target_id=${term.document} AND l.field_path=${kind})` : sql`AND false`)
      }
      // A route claim can remain published after required media is withdrawn. Page
      // positions therefore count projected, available documents, not SQL claims.
      let cursor = ''
      let available = 0
      let exhausted = false
      while (!exhausted && available < offset + limit + 1) {
        await ctx.checkBudget()
        const { rows } = await ctx.db.execute<RouteCandidate>(sql`
          SELECT c.pathname,c.document_id,e.version_id,r.content_hash FROM route_claims c
          LEFT JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
            AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
          LEFT JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id
            AND r.version_id=e.version_id AND r.site_id=c.site_id
          WHERE c.site_id=${site} AND c.collection=${model}
          AND c.state='published' AND c.pathname COLLATE "C" > ${cursor} COLLATE "C"
          ${sql.join(filters, sql` `)} ORDER BY c.pathname COLLATE "C" LIMIT 50`)
        exhausted = rows.length < 50
        const visible = await availableRoutes(ctx, site, model, rows)
        for (const { pathname } of rows) {
          cursor = pathname
          if (!visible.has(pathname)) continue
          if (available >= offset && items.length < limit) {
            await ctx.checkBudget()
            const content = await projectRoute(ctx, siteId, pathname)
            items.push({ pathname, title: content.title, summary: content.summary })
          }
          available++
          if (available >= offset + limit + 1) break
        }
      }
      more = available > offset + limit
    }
    const result = { schemaVersion: 1, siteId, model, page,
      nextPage: more && page < 100 ? page + 1 : null, truncated: more && page === 100, items }
    if (!isPublicListingV1(result)) throw new PublicReadError(503)
    return result
  })
}

export function readSettings(payload: Payload, siteId: string) {
  return publicSnapshot(payload, async ctx => {
    const { id: site, locale } = await activeSite(ctx, siteId)
    const { rows: [settings] } = await ctx.db.execute<{ document: string }>(sql`
      SELECT id::text AS document FROM site_settings WHERE site_id=${site} AND _status='published'`)
    if (!settings) throw new PublicReadError(404)
    const data = await publishedSnapshot(ctx, site, 'site-settings', settings.document)
    // Both menus often repeat the same destination. Resolve its approved
    // snapshot only once within this request and its consistent DB snapshot.
    const destinations = new Map<string, Promise<string | null>>()
    function destination(collection: string, target: string) {
      const key = `${collection}:${target}`
      let pending = destinations.get(key)
      if (!pending) {
        pending = (async () => {
          await ctx.checkBudget()
          const { rows: [claim] } = await ctx.db.execute<{ pathname: string }>(sql`
            SELECT pathname FROM route_claims WHERE site_id=${site} AND collection=${collection}
            AND document_id=${target} AND state='published'`)
          return claim && await visibleRoute(ctx, siteId, claim.pathname) ? claim.pathname : null
        })()
        destinations.set(key, pending)
      }
      return pending
    }
    async function navigation(value: unknown) {
      if (value == null) return []
      if (!Array.isArray(value) || value.length > 100) throw new PublicReadError(503)
      const items = []
      for (const row of value) {
        await ctx.checkBudget()
        if (!record(row) || typeof row.label !== 'string' || !record(row.target)) throw new PublicReadError(503)
        const model = getPublicProjection(row.target.relationTo)
        const target = id(row.target.value)
        if (!model || !target) continue
        const pathname = await destination(model.collection, target)
        if (pathname) items.push({ label: row.label, pathname })
      }
      return items
    }
    const optional = (value: unknown) => value == null ? undefined : value
    const contact = { ...(optional(data.contactName) !== undefined ? { name: data.contactName } : {}),
      ...(optional(data.contactEmail) !== undefined ? { email: data.contactEmail } : {}),
      ...(optional(data.contactPhone) !== undefined ? { phone: data.contactPhone } : {}) }
    const seo = { ...(optional(data.seoTitle) !== undefined ? { title: data.seoTitle } : {}),
      ...(optional(data.seoDescription) !== undefined ? { description: data.seoDescription } : {}),
      ...(optional(data.indexIntent) !== undefined ? { indexIntent: data.indexIntent } : {}) }
    const result = { schemaVersion: 1, siteId, title: data.title, locale, ...(data.tagline != null ? { tagline: data.tagline } : {}),
      ...(Object.keys(contact).length ? { contact } : {}), ...(Object.keys(seo).length ? { seo } : {}),
      mainNavigation: await navigation(data.mainNavigation), footerNavigation: await navigation(data.footerNavigation) }
    if (!isPublicSettingsV1(result)) throw new PublicReadError(503)
    return result
  })
}
