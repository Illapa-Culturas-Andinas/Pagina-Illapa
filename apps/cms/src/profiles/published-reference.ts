import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'
import type { PublicContext } from '../public/snapshot'
import { snapshotVersions } from '../public/read-cache.ts'
import { verifiesFingerprint } from '../editorial/fingerprint.ts'

/** Both publication decisions and public projection resolve the auxiliary
 * geographic parent through its exact published proof, never its working draft. */
export async function publishedDestination(ctx: PublicContext, site: number, id: unknown) {
  await ctx.checkBudget()
  const { rows: [proof] } = await ctx.db.execute<{ document_id: string; version_id: string; content_hash: string; fingerprint_algorithm: string }>(sql`
    SELECT c.document_id,e.version_id,r.content_hash,r.fingerprint_algorithm FROM route_claims c
    JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
      AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
    JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id AND r.version_id=e.version_id AND r.site_id=c.site_id
    WHERE c.site_id=${site} AND c.collection='pages' AND c.document_id=${String(id)} AND c.state='published'`)
  if (!proof) return false
  const version = (await snapshotVersions(ctx, 'pages', [proof.version_id])).docs[0]
  const fields = ctx.payload.collections.pages.config.custom?.illapaEditorial?.contentFields
  if (!version || !fields || String(version.parent) !== proof.document_id ||
    String(version.version.site) !== String(site) || !verifiesFingerprint(version.version, fields, site, proof)) throw new APIError('La publicación del destino relacionado no supera la verificación de integridad.', 503)
  return version.version.pageKind === 'destination'
}
