
import { createHmac, timingSafeEqual } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { isCanonicalPathV2, isPublicListingV2, type PublicListingItemV2 } from '../../../../packages/contracts/public-navigation-v2.ts'
import { verifiesFingerprint } from '../editorial/fingerprint'
import { categoriesForPath } from './categories-v2'
import { activeSite } from './evidence'
import { imageGeneration } from './image-generation'
import { publicImage } from './media'
import type { parseListingV2Query } from './navigation-v2-query'
import { id, record, requiredString } from './projections'
import { PublicReadError } from './query'
import { snapshotMedia, snapshotVersions } from './read-cache'
import { publicSnapshot, type PublicContext } from './snapshot'
import { hasRequiredMedia, publicationFields, requiredMedia } from './v1'
import { componentSections, pageV2Variant } from './v2'

type Candidate = { pathname: string; document_id: string; version_id: string; content_hash: string; fingerprint_algorithm: string | null }
const batchSize = 32

function listingCursor(secret: string, siteId: string, category: string, document: string) {
  const sign = (value: string) => createHmac('sha256', secret)
    .update(JSON.stringify(['illapa/public/v2/listing', siteId, category, document, value])).digest()
  return {
    encode(pathname: string) {
      const value = Buffer.from(pathname).toString('base64url')
      return value + '.' + sign(value).toString('base64url')
    },
    decode(cursor: string) {
      const [value, signature] = cursor.split('.')
      const actual = Buffer.from(signature, 'base64url')
      const path = Buffer.from(value, 'base64url')
      const pathname = path.toString('utf8')
      if (path.toString('base64url') !== value || actual.length !== 32 || actual.toString('base64url') !== signature ||
        !timingSafeEqual(actual, sign(value)) || !isCanonicalPathV2(pathname)) throw new PublicReadError(400)
      return pathname
    },
  }
}

async function pageCandidates(ctx: PublicContext, site: number, category: string, after: string) {
  await ctx.checkBudget()
  return (await ctx.db.execute<Candidate>(sql`
    SELECT c.pathname,c.document_id,e.version_id,r.content_hash,r.fingerprint_algorithm FROM route_claims c
    JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
      AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
    JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id
      AND r.version_id=e.version_id AND r.site_id=c.site_id
    WHERE c.site_id=${site} AND c.collection='pages' AND c.state='published'
      AND c.pathname COLLATE "C" > ${after} COLLATE "C"
      AND EXISTS (SELECT 1 FROM content_links l WHERE l.collection=c.collection AND l.document_id=c.document_id
        AND l.slot='published' AND l.target_collection='categories' AND l.target_id=${category}
        AND l.field_path IN ('primaryCategory','categories'))
    ORDER BY c.pathname COLLATE "C" LIMIT ${batchSize}`)).rows
}

async function publicItems(ctx: PublicContext, siteId: string, site: number, category: string, rows: Candidate[]) {
  const fields = publicationFields(ctx.payload, 'pages')
  const { docs } = await snapshotVersions(ctx, 'pages', rows.map(row => row.version_id))
  const versions = new Map(docs.map(row => [String(row.id), row]))
  const pages = []
  for (const row of rows) {
    const native = versions.get(row.version_id)
    const data = native?.version
    if (!record(data) || String(native?.parent) !== row.document_id || id(data.site) !== String(site) || data.pathname !== row.pathname ||
      !verifiesFingerprint(data, fields, site, row)) throw new PublicReadError(503)
    // Recheck the approved relation independently of the coarse index.
    if (id(data.primaryCategory) !== category && !(Array.isArray(data.categories) && data.categories.some(value => id(value) === category))) continue
    if (data.pageKind === 'category-landing') continue
    // A listing and a full route must apply the same current published image
    // policy and profile/schema validation, in their own consistent snapshot.
    await pageV2Variant.prepare?.(ctx, site, data)
    const sections = componentSections(data)
    const card = sections.find(section => section.block.imageIds?.(section.row).length)
    pages.push({ row, data, requirement: requiredMedia(data, sections), card })
  }
  await ctx.checkBudget()
  const media = await snapshotMedia(ctx, site, [...new Set(pages.flatMap(page => page.requirement.ids))])
  return pages.flatMap(({ row, data, requirement, card }): PublicListingItemV2[] => {
    if (!hasRequiredMedia(requirement, media)) return []
    const seo = record(data.seo) ? data.seo : {}
    const { pathname } = row
    const image = card ? publicImage({ images: undefined, siteId, media,
      target: { pathname, section: card.index, ...(card.row.blockType === 'gallery' ? { item: 0 } : {}) },
      generation: imageGeneration(siteId, pathname, row.version_id, row.content_hash),
      mediaId: card.block.imageIds?.(card.row)[0] ?? null,
    }) : null
    return [{ pathname, title: requiredString(data.title), summary: requiredString(data.summary),
      seo: { title: requiredString(seo.title), description: requiredString(seo.description), indexIntent: seo.indexIntent === 'index' ? 'index' : 'noindex' },
      image }]
  })
}

export function readPublicListingV2(payload: Payload, { siteId, category, cursor, limit }: ReturnType<typeof parseListingV2Query>) {
  return publicSnapshot(payload, async ctx => {
    const { id: site } = await activeSite(ctx, siteId)
    const node = (await categoriesForPath(ctx, site, category)).find(item => item.pathname === category)
    if (!node) throw new PublicReadError(404)
    const signing = listingCursor(payload.config.secret, siteId, category, node.term.document)
    let after = cursor === null ? '' : signing.decode(cursor)
    const available: PublicListingItemV2[] = []
    while (available.length <= limit) {
      const rows = await pageCandidates(ctx, site, node.term.document, after)
      if (!rows.length) break
      available.push(...await publicItems(ctx, siteId, site, node.term.document, rows))
      if (rows.length < batchSize) break
      after = rows.at(-1)!.pathname
    }
    const items = available.slice(0, limit)
    const hasMore = available.length > limit
    const result = { schemaVersion: 2, siteId, category, items, hasMore, nextCursor: hasMore ? signing.encode(items.at(-1)!.pathname) : null } as const
    if (!isPublicListingV2(result)) throw new PublicReadError(503)
    return result
  })
}
