import { sql } from '@payloadcms/db-postgres'
import { APIError, type PayloadRequest } from 'payload'

export function requireEditorialIdentity(req: PayloadRequest) {
  if (!req.user || req.user.collection !== 'users' || !Number.isSafeInteger(req.user.id) || req.user.id <= 0) {
    throw new APIError('Authentication required', 403)
  }
  return req.user.id
}

// Read-only preflight: anonymous/invalid identities never open a transaction.
// This is not the authorization decision; authority is re-read under the guard.
export async function preauthenticate(req: PayloadRequest) {
  const id = requireEditorialIdentity(req)
  const result = await req.payload.db.pool.query(`SELECT id FROM users WHERE id = $1
    AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)`, [id])
  if (!result.rows.length) throw new APIError('Current authority required', 403)
}

export async function transactionDB(req: PayloadRequest) {
  const id = await req.transactionID
  if (id == null || !req.payload.db.sessions?.[id]) throw new APIError('Editorial transaction required', 403)
  // Payload 3.93 types sessions.db as unknown; the Postgres adapter stores its
  // Drizzle transaction here (same execute contract as the adapter database).
  return req.payload.db.sessions[id].db as typeof req.payload.db.drizzle
}

// Same serialization point as TER-8 user revocation. Always acquire before reads.
export async function lockAuthority(req: PayloadRequest) {
  const db = await transactionDB(req)
  await db.execute(sql`UPDATE illapa_authority_guard SET revision = revision + 1 WHERE id = 1`)
  return db
}

export async function currentActor(req: PayloadRequest) {
  const id = requireEditorialIdentity(req)
  const db = await transactionDB(req)
  const result = await db.execute<{ id: number; role: string }>(sql`
    SELECT id, role FROM users WHERE id = ${id}
    AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)`)
  if (!result.rows[0]) throw new APIError('Current authority required', 403)
  return result.rows[0]
}

export async function requireRole(req: PayloadRequest, site: number, role: string) {
  const actor = await currentActor(req)
  const db = await transactionDB(req)
  const result = await db.execute(sql`SELECT id FROM site_memberships
    WHERE "user_id" = ${actor.id} AND site_id = ${site} AND role = ${role}`)
  if (!result.rows.length) throw new APIError('Editorial resource unavailable', 403)
  return actor.id
}
