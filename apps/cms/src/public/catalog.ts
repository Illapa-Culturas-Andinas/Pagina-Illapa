import { snapshotVersions, snapshotMedia } from './read-cache'
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { verifiesFingerprint } from '../editorial/fingerprint'
import { PublicReadError, type parseListingQuery } from './query'
import { getPublicProjection, id, record } from './projections'
import { publicSnapshot, type PublicContext } from './snapshot'
import { hasRequiredMedia, projectRoute, publicationFields, requiredMedia } from './v1'
import { activeSite } from './evidence'
import { readClaimedTerm, readClaimedTerms, termClaims } from './term'
import { visibleRoute } from './settings'
import { availableWindow } from './window'
import { isPublicListingV1, type TermModel } from './catalog-contract'

type ListingQuery = ReturnType<typeof parseListingQuery>
type ContentModel = Exclude<ListingQuery['model'], TermModel>
const routeBatch = 50

async function terms(ctx: PublicContext, site: number, model: TermModel, offset: number, limit: number) {
  const claims = await termClaims(ctx, site, model, sql``, sql`LIMIT ${limit} OFFSET ${offset}`)
  return readClaimedTerms(ctx, site, model, claims)
}

/** Parent slugs come from published claims only, resolved in one statement. */
async function withParents(ctx: PublicContext, site: number, model: TermModel, items: Awaited<ReturnType<typeof terms>>) {
  const parents = [...new Set(items.flatMap(item => id(item.data.parent) ?? []))]
  const claims = parents.length ? await termClaims(ctx, site, model,
    sql`AND c.document_id IN (${sql.join(parents.map(value => sql`${value}`), sql`,`)})`, sql``) : []
  const slugs = new Map(claims.map(claim => [claim.document_id, claim.slug]))
  return items.map(({ slug, title, data }) => ({ slug, title, parent: slugs.get(id(data.parent) ?? '') ?? null }))
}

type RouteCandidate = { pathname: string; document_id: string; version_id: string | null; content_hash: string | null; fingerprint_algorithm: string | null }

// Check exact approved versions and effective media once per SQL batch. Full DTO
// projection is needed only for returned items, never for skipped page positions.
async function availableRoutes(ctx: PublicContext, site: number, model: ContentModel, rows: RouteCandidate[]) {
  if (!rows.length) return new Set<string>()
  await ctx.checkBudget()
  if (rows.some(row => !row.version_id || !row.content_hash)) throw new PublicReadError(503)
  const versions = await snapshotVersions(ctx, model, rows.map(row => row.version_id!))
  const byVersion = new Map(versions.docs.map(version => [String(version.id), version]))
  const fields = publicationFields(ctx.payload, model)
  const projection = getPublicProjection(model)
  if (!projection) throw new PublicReadError(503)
  const candidates = rows.flatMap(row => {
    const native = byVersion.get(row.version_id!)
    const snapshot = native?.version
    if (!record(snapshot) || String(native?.parent) !== row.document_id || id(snapshot.site) !== String(site) ||
      snapshot.pathname !== row.pathname || !verifiesFingerprint(snapshot, fields, site, row)) throw new PublicReadError(503)
    // ADR-007 §2.8: unified pages that v1 cannot represent are not listed by v1.
    if (model === 'pages' && snapshot.pageKind === 'generic') return []
    try {
      return [{ pathname: row.pathname, media: requiredMedia(snapshot, projection.sections?.(snapshot) ?? []) }]
    } catch (error) {
      if (error instanceof PublicReadError && error.status === 404) return []
      throw error
    }
  })
  const media = await snapshotMedia(ctx, site, [...new Set(candidates.flatMap(candidate => candidate.media.ids))])
  return new Set(candidates.filter(candidate => hasRequiredMedia(candidate.media, media)).map(candidate => candidate.pathname))
}

async function routeFilters(ctx: PublicContext, site: number, { siteId, category, tag, related }: ListingQuery) {
  const filters: ReturnType<typeof sql>[] = []
  for (const [kind, slug] of [['categories', category], ['tags', tag]] as const) {
    if (!slug) continue
    const [term] = await termClaims(ctx, site, kind, sql`AND c.slug=${slug}`, sql`LIMIT 1`)
    if (term) await readClaimedTerm(ctx, site, kind, term)
    filters.push(term ? sql`AND EXISTS (SELECT 1 FROM content_links l WHERE l.collection=c.collection
      AND l.document_id=c.document_id AND l.slot='published' AND l.target_collection=${kind}
      AND l.target_id=${term.document_id} AND l.field_path=${kind})` : sql`AND false`)
  }
  if (related) {
    // Hubs: documents that name an available route in a relationship field or as parent.
    filters.push(await visibleRoute(ctx, siteId, related) ? sql`AND EXISTS (SELECT 1 FROM content_links l
      JOIN route_claims t ON t.site_id=c.site_id AND t.collection=l.target_collection AND t.document_id=l.target_id
      WHERE l.collection=c.collection AND l.document_id=c.document_id AND l.slot='published'
      AND t.state='published' AND t.pathname=${related}
      AND (l.field_path=l.target_collection OR l.field_path='parent'))` : sql`AND false`)
  }
  return filters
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
      items.push(...await withParents(ctx, site, model, rows.slice(0, limit)))
    } else {
      const filters = await routeFilters(ctx, site, query)
      // A route claim can remain published after required media is withdrawn. Page
      // positions therefore count projected, available documents, not SQL claims.
      const found = await availableWindow<RouteCandidate>({ offset, limit, batchSize: routeBatch,
        fetchBatch: async after => {
          await ctx.checkBudget()
          const { rows } = await ctx.db.execute<RouteCandidate>(sql`
            SELECT c.pathname,c.document_id,e.version_id,r.content_hash,r.fingerprint_algorithm FROM route_claims c
            LEFT JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
              AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
            LEFT JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id
              AND r.version_id=e.version_id AND r.site_id=c.site_id
            WHERE c.site_id=${site} AND c.collection=${model}
            AND c.state='published' AND c.pathname COLLATE "C" > ${after?.pathname ?? ''} COLLATE "C"
            ${sql.join(filters, sql` `)} ORDER BY c.pathname COLLATE "C" LIMIT ${routeBatch}`)
          return rows
        },
        availableIn: async rows => {
          const visible = await availableRoutes(ctx, site, model, rows)
          return row => visible.has(row.pathname)
        },
      })
      for (const { pathname } of found.selected) {
        await ctx.checkBudget()
        const content = await projectRoute(ctx, siteId, pathname) as { title: string; summary: string }
        items.push({ pathname, title: content.title, summary: content.summary })
      }
      more = found.more
    }
    const result = { schemaVersion: 1, siteId, model, page,
      nextPage: more && page < 100 ? page + 1 : null, truncated: more && page === 100, items }
    if (!isPublicListingV1(result)) throw new PublicReadError(503)
    return result
  })
}
