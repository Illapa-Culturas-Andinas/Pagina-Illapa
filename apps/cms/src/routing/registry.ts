import { sql } from '@payloadcms/db-postgres'
import { APIError, type PayloadRequest } from 'payload'
import { transactionDB } from '../editorial/authority'
import { normalizePathname } from './pathname'
import { attest } from '../operations/attestation'

/** Derived ownership index, never a second editable pathname. All calls run
 * under the TER-9 authority guard and the caller's PostgreSQL transaction.
 */
export async function reserveRoute(req: PayloadRequest, site: number, collection: string, id: string, pathname: unknown) {
  const path = normalizePathname(pathname)
  const db = await transactionDB(req)
  const taken = await db.execute<{ collection: string; document_id: string }>(sql`SELECT collection, document_id FROM route_claims WHERE site_id = ${site} AND pathname = ${path}`)
  if (taken.rows[0] && (taken.rows[0].collection !== collection || taken.rows[0].document_id !== id)) {
    throw new APIError(`La ruta ya pertenece a un contenido ${taken.rows[0].collection} de este sitio.`, 409)
  }
  await db.execute(sql`DELETE FROM route_claims WHERE site_id = ${site} AND collection = ${collection} AND document_id = ${id} AND state = 'reserved' AND pathname <> ${path}`)
  const claim = await db.execute(sql`INSERT INTO route_claims (site_id, pathname, collection, document_id, state)
    VALUES (${site}, ${path}, ${collection}, ${id}, 'reserved') ON CONFLICT (site_id, pathname)
    DO UPDATE SET pathname = EXCLUDED.pathname
    WHERE route_claims.collection = EXCLUDED.collection AND route_claims.document_id = EXCLUDED.document_id
    RETURNING document_id`)
  if (!claim.rows.length) throw new APIError('La ruta fue reservada por otro contenido. Elija otra ruta.', 409)
}

export async function publishRoute(req: PayloadRequest, site: number, collection: string, id: string, version: string, actor: number, reviewer: number | null, snapshot: object, contentHash: string) {
  const path = normalizePathname(Reflect.get(snapshot, 'pathname'))
  const db = await transactionDB(req)
  const previous = await db.execute<{ pathname: string }>(sql`SELECT pathname FROM route_claims WHERE site_id = ${site} AND collection = ${collection} AND document_id = ${id} AND state = 'published'`)
  const old = previous.rows[0]?.pathname ?? null
  const change = Reflect.get(snapshot, 'routeChange') as { reason?: string; decision?: string; note?: string } | undefined
  if (old && old !== path && (!change?.reason?.trim() || !change.note?.trim() || !['replace', 'redirect-proposal'].includes(change.decision ?? ''))) {
    throw new APIError('Cambiar una URL publicada exige motivo, decisión y nota de impacto revisados.', 409)
  }
  await reserveRoute(req, site, collection, id, path)
  // The attested route event is the decision; the database derives the published
  // claim from it (illapa_route_publication) and retires the previous one.
  const mode = reviewer === null ? 'direct' : 'reviewed'
  await attest(db, 'route_events', { site_id: site, collection, document_id: id, version_id: version, old_pathname: old, pathname: path,
    actor_id: actor, reviewer_id: reviewer, reason: change?.reason ?? null, decision: change?.decision ?? null, note: change?.note ?? null,
    publication_mode: mode, content_hash: contentHash })
  await db.execute(sql`INSERT INTO route_events (site_id, collection, document_id, version_id, old_pathname, pathname, actor_id, reviewer_id, reason, decision, note, publication_mode, content_hash)
    VALUES (${site}, ${collection}, ${id}, ${version}, ${old}, ${path}, ${actor}, ${reviewer}, ${change?.reason ?? null}, ${change?.decision ?? null}, ${change?.note ?? null}, ${mode}, ${contentHash})`)
  // No rows match once the database has derived the claim. They only apply to a
  // schema reverted below 20261127_100001 (disposable migrate:down), which keeps it operational.
  await db.execute(sql`UPDATE route_claims SET state = 'previous' WHERE site_id = ${site} AND collection = ${collection} AND document_id = ${id} AND state = 'published' AND pathname <> ${path}`)
  await db.execute(sql`UPDATE route_claims SET state = 'published' WHERE site_id = ${site} AND pathname = ${path} AND collection = ${collection} AND document_id = ${id} AND state <> 'published'`)
}
