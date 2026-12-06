import { sql } from '@payloadcms/db-postgres'
import { verifiesFingerprint } from '../editorial/fingerprint'
import { PublicReadError } from './query'
import { id, record } from './projections'
import type { PublicContext } from './snapshot'
import type { TermModel } from './catalog-contract'
import { snapshotVersions } from './read-cache'

export async function activeSite(ctx: PublicContext, siteId: string) {
  const { rows: [site] } = await ctx.db.execute<{ id: number; locale: string; market: string }>(sql`
    SELECT id,primary_locale::text AS locale,market::text AS market FROM sites
    WHERE site_id=${siteId} AND status='active' FOR SHARE`)
  if (!site) throw new PublicReadError(404)
  return site
}

// The working revision advances on edit. Only a publish event identifies the approved native snapshot.
export async function publishedSnapshot(ctx: PublicContext, site: number, collection: TermModel | 'site-settings', document: string) {
  return (await publishedSnapshots(ctx, site, collection, [document])).get(document)!
}

/** Same evidence as publishedSnapshot for a page of documents: one proof
 * statement and one native version read, then the identical per-document
 * checks (parent, site, content hash). Any missing or altered proof fails the
 * whole read with 503, as the per-document loop did.
 */
export async function publishedSnapshots(ctx: PublicContext, site: number, collection: TermModel | 'site-settings', documents: string[]) {
  const snapshots = new Map<string, { data: Record<string, unknown>; version: string; hash: string }>()
  const unique = [...new Set(documents)]
  if (!unique.length) return snapshots
  await ctx.checkBudget()
  const { rows } = await ctx.db.execute<{ document_id: string; version_id: string; content_hash: string; fingerprint_algorithm: string }>(sql`
    SELECT d.document_id,e.version_id,r.content_hash,r.fingerprint_algorithm FROM (VALUES ${sql.join(unique.map(value => sql`(${value}::text)`), sql`,`)}) d(document_id)
    JOIN LATERAL (SELECT document_id,version_id FROM editorial_events WHERE collection=${collection}
       AND document_id=d.document_id AND action='publish' ORDER BY id DESC LIMIT 1) e ON true
    JOIN editorial_revisions r ON r.collection=${collection} AND r.document_id=e.document_id
      AND r.version_id=e.version_id AND r.site_id=${site}`)
  const proofs = new Map(rows.map(row => [row.document_id, row]))
  if (unique.some(document => !proofs.has(document))) throw new PublicReadError(503)
  const fields = ctx.payload.collections[collection].config.custom?.illapaEditorial?.contentFields
  if (!Array.isArray(fields) || !fields.length) throw new PublicReadError(503)
  const versions = await snapshotVersions(ctx, collection, unique.map(document => proofs.get(document)!.version_id))
  const byVersion = new Map(versions.docs.map(version => [String(version.id), version]))
  for (const document of unique) {
    const proof = proofs.get(document)!
    const native = byVersion.get(String(proof.version_id))
    const data = native?.version
    if (!record(data) || String(native?.parent) !== document || id(data.site) !== String(site) ||
      !verifiesFingerprint(data, fields, site, proof, collection === 'site-settings' ? 'site-settings' : 'taxonomy')) throw new PublicReadError(503)
    snapshots.set(document, { data, version: proof.version_id, hash: proof.content_hash })
  }
  return snapshots
}
