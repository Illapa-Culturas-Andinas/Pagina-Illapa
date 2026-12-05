/** TER-34 · Application attestation of governed decisions.
 *
 * The runtime PostgreSQL role is shared by every person, so the database cannot
 * tell the CMS from anyone else holding that credential. Before each insert of a
 * decision row (editorial event, revision evidence, route publication, media
 * event or withdrawal, declarative exposure, site activation) the CMS signs the
 * row with ILLAPA_ATTESTATION_KEY, bound to this database generation and the
 * current transaction; `illapa_attestation_guard` (migration
 * 20261127_100001_db_authority) recomputes the HMAC with its copy of the key and
 * refuses the row otherwise. Without the key the CMS refuses the write (503).
 *
 * The field lists below and the SQL guard are one contract: change both or none.
 */
import { createHmac } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'

export const attestationFields = {
  editorial_events: ['collection', 'document_id', 'version_id', 'actor_id', 'action', 'policy_id', 'previous_slug', 'next_slug', 'site_id', 'publication_mode'],
  editorial_revisions: ['collection', 'document_id', 'version_id', 'author_id', 'site_id', 'content_hash'],
  route_events: ['site_id', 'collection', 'document_id', 'version_id', 'old_pathname', 'pathname', 'actor_id', 'reviewer_id', 'reason', 'decision', 'note', 'publication_mode', 'content_hash'],
  media_events: ['media_id', 'revision', 'action', 'actor_id', 'site_id'],
  media_withdrawals: ['media_id', 'actor_id', 'reason', 'site_id'],
  declarative_exposures: ['definition_id', 'site_id', 'actor_id', 'decision', 'reason'],
  sites: ['site_key', 'actor_id'],
} as const

export type AttestationKind = keyof typeof attestationFields
type Value = string | number | null | undefined
export type AttestedRow<K extends AttestationKind> = { [F in (typeof attestationFields)[K][number]]: Value }
type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }> }

export type AttestationKey = { id: string; secret: Buffer }

/** ILLAPA_ATTESTATION_KEY_ID (1-32 of A-Z a-z 0-9 _ -) and ILLAPA_ATTESTATION_KEY
 * (32-64 random bytes, hex). Never PAYLOAD_SECRET: a separate, rotatable key. */
export function attestationKey(env: Record<string, string | undefined> = process.env): AttestationKey | undefined {
  const id = env.ILLAPA_ATTESTATION_KEY_ID, secret = env.ILLAPA_ATTESTATION_KEY
  if (!id || !/^[A-Za-z0-9_-]{1,32}$/.test(id) || !secret || !/^(?:[0-9a-fA-F]{2}){32,64}$/.test(secret)) return undefined
  return { id, secret: Buffer.from(secret, 'hex') }
}

function int32(value: number) {
  const buffer = Buffer.alloc(4)
  buffer.writeUInt32BE(value)
  return buffer
}

/** Same bytes as `illapa_attestation_message`: tag, item count, then per item
 * 0x00 for NULL or 0x01 + 4-byte big-endian UTF-8 length + bytes. */
export function attestationMessage(kind: string, instance: string, tx: string, fields: readonly (string | null)[]) {
  const items = [kind, instance, tx, ...fields]
  const parts = [Buffer.from('illapa-attestation/v1', 'utf8'), int32(items.length)]
  for (const item of items) {
    if (item === null) { parts.push(Buffer.from([0])); continue }
    const bytes = Buffer.from(item, 'utf8')
    parts.push(Buffer.from([1]), int32(bytes.length), bytes)
  }
  return Buffer.concat(parts)
}

function text(value: Value): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new APIError('Attested values must be integers or text', 500)
    return String(value)
  }
  return value
}

export function attestationValue<K extends AttestationKind>(key: AttestationKey, kind: K, instance: string, tx: string, row: AttestedRow<K>) {
  const fields = attestationFields[kind].map(name => text((row as Record<string, Value>)[name]))
  const mac = createHmac('sha256', key.secret).update(attestationMessage(kind, instance, tx, fields)).digest('hex')
  return `${key.id}:${mac}`
}

// Once the schema verifies attestations it keeps doing so; a schema reverted
// below 20261127_100001 (disposable down/up, TER-8) verifies nothing to sign for.
let verifying = false
async function databaseVerifies(db: Executor) {
  if (verifying) return true
  const { rows: [row] } = await db.execute(sql`SELECT to_regprocedure('public.illapa_attestation_context()') IS NOT NULL AS ready`) as { rows: { ready: boolean }[] }
  verifying = row?.ready === true
  return verifying
}

/** Signs the next decision row of `kind` written on `db`, which must be the
 * transaction that inserts it. Call immediately before that insert. Fails
 * closed (503) without the key, whatever the schema. */
export async function attest<K extends AttestationKind>(db: Executor, kind: K, row: AttestedRow<K>) {
  const key = attestationKey()
  if (!key) throw new APIError('Application attestation key unavailable', 503)
  if (!await databaseVerifies(db)) return
  const { rows: [context] } = await db.execute(sql`SELECT instance, tx FROM illapa_attestation_context()`) as { rows: { instance: string | null; tx: string }[] }
  if (!context?.instance) throw new APIError('Database attestation context unavailable', 503)
  await db.execute(sql`SELECT set_config('illapa.attestation', ${attestationValue(key, kind, context.instance, context.tx, row)}, true)`)
}
