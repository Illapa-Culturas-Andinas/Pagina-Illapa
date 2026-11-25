import { sql } from '@payloadcms/db-postgres'
import type { CollectionSlug, Payload } from 'payload'
import { fingerprint } from '../editorial/workflow'
import { loadVariant, type Manifest } from '../media/storage'
import { PublicReadError, type parseImageQuery } from './query'
import { id, record } from './projections'
import { projectRoute } from './v1'
import { publicSnapshot } from './snapshot'

type ImageQuery = ReturnType<typeof parseImageQuery>

/** The URL identifies a use in a published route, never a media row or storage key. */
export function readPublicImage(payload: Payload, { siteId, pathname, section, variant, generation }: ImageQuery) {
  return publicSnapshot(payload, async ctx => {
    // This verifies the active site, current route claim, exact approved native
    // version/hash, public projection and all governed media references first.
    const content = await projectRoute(ctx, siteId, pathname, true)
    if (!record(content)) throw new PublicReadError(404)
    // An extension must explicitly project this block and its URL. A native
    // block merely present in storage does not opt its bytes into public use.
    const output = content as Record<string, unknown>
    const projectedSections = Array.isArray(output.sections) ? output.sections :
      record(output.details) && Array.isArray(output.details.sections) ? output.details.sections : []
    const projected = projectedSections[section]
    const expectedURL = '/public/v1/image?' + new URLSearchParams({
      siteId, pathname, section: String(section), variant, generation,
    }).toString()
    if (!record(projected) || projected.type !== 'governed-image' || !record(projected.image) ||
      !record(projected.image.urls) || projected.image.urls[variant] !== expectedURL) throw new PublicReadError(404)
    const { rows: [owner] } = await ctx.db.execute<{
      site: number; collection: string; document: string; version: string; hash: string
    }>(sql`SELECT s.id AS site,c.collection,c.document_id AS document,e.version_id AS version,
      r.content_hash AS hash FROM sites s JOIN route_claims c ON c.site_id=s.id
      JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
        AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
      JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id
        AND r.version_id=e.version_id AND r.site_id=s.id
      WHERE s.site_id=${siteId} AND s.status='active' AND c.pathname=${pathname} AND c.state='published'
      FOR SHARE OF s,c`)
    if (!owner) throw new PublicReadError(404)
    const collection = owner.collection as CollectionSlug
    const fields = ctx.payload.collections[collection]?.config.custom?.illapaEditorial?.contentFields
    if (!Array.isArray(fields) || !fields.length) throw new PublicReadError(503)
    const { docs: [revision] } = await ctx.payload.findVersions({ collection, req: ctx.req,
      overrideAccess: true, where: { id: { equals: owner.version }, parent: { equals: owner.document } },
      depth: 0, limit: 1 })
    const data = revision?.version
    if (!record(data) || id(data.site) !== String(owner.site) ||
      fingerprint(data, fields, owner.site) !== owner.hash || data.pathname !== pathname) throw new PublicReadError(503)
    const sections = data.sections
    const block = Array.isArray(sections) ? sections[section] : undefined
    if (!record(block) || block.blockType !== 'governed-image') throw new PublicReadError(404)
    const mediaId = id(block.image)
    if (!mediaId) throw new PublicReadError(503)
    const { rows: [media] } = await ctx.db.execute<{ manifest: Manifest }>(sql`
      SELECT m.manifest FROM media m JOIN sites s ON s.id=m.site_id
      WHERE m.id=${mediaId}::integer AND m.site_id=${owner.site} AND s.status='active'
        AND m.kind='image' AND m.state='published' AND m.revision IS NOT NULL
        AND length(trim(m.license))>0 AND length(trim(m.rights_evidence))>0
        AND NOT EXISTS (SELECT 1 FROM media_withdrawals w WHERE w.media_id=m.id)
      FOR SHARE OF m,s`)
    if (!media) throw new PublicReadError(404)
    const hash = media.manifest?.[variant]
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw new PublicReadError(503)
    try { return await loadVariant(hash) } catch { throw new PublicReadError(503) }
  })
}
