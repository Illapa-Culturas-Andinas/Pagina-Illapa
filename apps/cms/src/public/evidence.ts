import { sql } from '@payloadcms/db-postgres'
import { fingerprint } from '../editorial/workflow'
import { PublicReadError } from './query'
import { id, record } from './projections'
import type { PublicContext } from './snapshot'
import type { TermModel } from './catalog-contract'

export async function activeSite(ctx: PublicContext, siteId: string) {
  const { rows: [site] } = await ctx.db.execute<{ id: number; locale: string; market: string }>(sql`
    SELECT id,primary_locale::text AS locale,market::text AS market FROM sites
    WHERE site_id=${siteId} AND status='active' FOR SHARE`)
  if (!site) throw new PublicReadError(404)
  return site
}

// The working revision advances on edit. Only a publish event identifies the approved native snapshot.
export async function publishedSnapshot(ctx: PublicContext, site: number, collection: TermModel | 'site-settings', document: string) {
  await ctx.checkBudget()
  const { rows: [proof] } = await ctx.db.execute<{ version_id: string; content_hash: string }>(sql`
    SELECT e.version_id,r.content_hash FROM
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
  return { data, version: proof.version_id, hash: proof.content_hash }
}
