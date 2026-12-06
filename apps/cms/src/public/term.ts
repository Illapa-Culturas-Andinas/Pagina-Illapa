import { snapshotMedia } from './read-cache'
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { PublicReadError } from './query'
import { categoryPathname } from '../routing/derive'
import { id, optionalString } from './projections'
import { activeSite, publishedSnapshots } from './evidence'
import { imageGeneration } from './image-generation'
import { publicImage } from './media'
import { publicSnapshot, type PublicContext } from './snapshot'
import { isPublicTermV1, relatedTerms, type TermModel } from './catalog-contract'

type Claim = { document_id: string; slug: string }
const table = (model: TermModel) => model === 'tags' ? sql`tags` : sql`categories`

/** Published slug claims whose current published row still carries that slug. */
export async function termClaims(ctx: PublicContext, site: number, model: TermModel, where: ReturnType<typeof sql>, page: ReturnType<typeof sql>) {
  await ctx.checkBudget()
  const { rows } = await ctx.db.execute<Claim>(sql`
    SELECT c.document_id,c.slug FROM taxonomy_slug_claims c JOIN ${table(model)} t
      ON t.id::text=c.document_id AND t.slug=c.slug AND t.site_id=c.site_id AND t._status='published'
    WHERE c.site_id=${site} AND c.collection=${model} AND c.published ${where}
    ORDER BY c.slug COLLATE "C" ${page}`)
  return rows
}

export async function readClaimedTerm(ctx: PublicContext, site: number, model: TermModel, claim: Claim) {
  return (await readClaimedTerms(ctx, site, model, [claim]))[0]
}

/** Claims in their given order, with each approved snapshot read and verified
 * in one batch per page instead of one round trip per term.
 */
export async function readClaimedTerms(ctx: PublicContext, site: number, model: TermModel, claims: Claim[]) {
  const snapshots = await publishedSnapshots(ctx, site, model, claims.map(claim => claim.document_id))
  return claims.map(claim => {
    const snapshot = snapshots.get(claim.document_id)!
    if (claim.slug !== snapshot.data.slug || typeof snapshot.data.title !== 'string') throw new PublicReadError(503)
    return { ...snapshot, document: claim.document_id, slug: claim.slug, title: snapshot.data.title }
  })
}

const claimFor = async (ctx: PublicContext, site: number, model: TermModel, document: string) =>
  (await termClaims(ctx, site, model, sql`AND c.document_id=${document}`, sql`LIMIT 1`))[0]

/** Published term data. TER-40 derives category navigation from its approved ancestry. */
export async function projectTerm(ctx: PublicContext, siteId: string, model: TermModel, slug: string, { hierarchy = true, descendants = true, requireAncestors = false } = {}) {
  const { id: site } = await activeSite(ctx, siteId)
  const [claim] = await termClaims(ctx, site, model, sql`AND c.slug=${slug}`, sql`LIMIT 1`)
  if (!claim) throw new PublicReadError(404)
  const term = await readClaimedTerm(ctx, site, model, claim)
  const mediaId = id(term.data.image)
  const media = await snapshotMedia(ctx, site, mediaId ? [mediaId] : [])
  const image = mediaId && media.get(mediaId)?.kind === 'image' ? publicImage({ images: ctx.images, siteId,
    target: { model, term: slug }, generation: imageGeneration(siteId, `${model}:${slug}`, term.version, term.hash), media, mediaId }) : null

  const ancestors: { slug: string; title: string }[] = []
  const children: { slug: string; title: string; sortOrder: number }[] = []
  let childrenTruncated = false
  if (hierarchy) {
    const seen = new Set([term.document])
    let parent = id(term.data.parent)
    for (let depth = 0; parent; depth++) {
      if (depth >= 20 || seen.has(parent)) throw new PublicReadError(503)
      seen.add(parent)
      const above = await claimFor(ctx, site, model, parent)
      if (!above) {
        if (requireAncestors) throw new PublicReadError(404)
        break
      }
      const ancestor = await readClaimedTerm(ctx, site, model, above)
      ancestors.unshift({ slug: ancestor.slug, title: ancestor.title })
      parent = id(ancestor.data.parent)
    }
  }
  if (hierarchy && descendants) {
    const linked = await termClaims(ctx, site, model, sql`AND EXISTS (SELECT 1 FROM content_links l
      WHERE l.collection=${model} AND l.document_id=c.document_id AND l.slot='published' AND l.field_path='parent'
      AND l.target_collection=${model} AND l.target_id=${term.document})`, sql`LIMIT ${relatedTerms + 1}`)
    childrenTruncated = linked.length > relatedTerms
    for (const child of await readClaimedTerms(ctx, site, model, linked.slice(0, relatedTerms)))
      children.push({ slug: child.slug, title: child.title, sortOrder: Number(child.data.sortOrder ?? 0) })
    children.sort((a, b) => a.sortOrder - b.sortOrder || (a.slug < b.slug ? -1 : 1))
  }
  const description = optionalString(term.data.description)
  const result = { schemaVersion: 1, siteId, model, slug, title: term.title,
    ...(description !== undefined ? { description } : {}),
    indexIntent: term.data.indexIntent === 'index' ? 'index' : 'noindex', image, ancestors,
    children: children.map(child => ({ slug: child.slug, title: child.title })), childrenTruncated }
  if (!isPublicTermV1(result)) throw new PublicReadError(503)
  return result
}

export async function publishedCategoryPath(ctx: PublicContext, siteId: string, site: number, target: string) {
  const claim = await claimFor(ctx, site, 'categories', target)
  if (!claim) return null
  try {
    const term = await projectTerm(ctx, siteId, 'categories', claim.slug, { descendants: false, requireAncestors: true })
    const chain = [...term.ancestors, term]
    return categoryPathname(term.slug, new Map(chain.map(({ slug }, index) =>
      [slug, { id: slug, slug, parent: chain[index - 1]?.slug ?? null }])))
  } catch (error) {
    if (error instanceof PublicReadError && error.status === 404) return null
    if (!(error instanceof PublicReadError)) throw new PublicReadError(503)
    throw error
  }
}

export function readTerm(payload: Payload, { siteId, model, slug }: { siteId: string; model: TermModel; slug: string }) {
  return publicSnapshot(payload, ctx => projectTerm(ctx, siteId, model, slug))
}
