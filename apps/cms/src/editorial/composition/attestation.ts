import { createHmac } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'
import { attestationKey, attestationMessage, type AttestationKey } from '../../operations/attestation.ts'

/** TER-46/47 · Application attestation of template decisions. Same key, vault,
 * encoding and single-use ledger as the TER-34 decision attestation
 * (operations/attestation.ts); `illapa_template_evidence_guard` (migration
 * 20261205_232030_ter46_templates) recomputes the HMAC over these exact fields
 * with `illapa_verify_attestation`. The field lists below and the SQL guard are
 * one contract: change both or none.
 *
 * Every field the evidence row asserts is signed: title and description of a
 * revision, the decision detail of an event (jsonb text as PostgreSQL stores
 * it), the title of a publication, and the source revision of the page and the
 * template revision of a promotion. */
export const templateAttestationFields = {
  template_revisions: ['template_id', 'revision', 'author_id', 'origin', 'structure_hash', 'title', 'description'],
  template_events: ['template_id', 'revision', 'actor_id', 'action', 'mode', 'detail'],
  template_publications: ['template_id', 'version', 'revision', 'structure_hash', 'title', 'publisher_id', 'approver_id', 'mode', 'impact_hash'],
  template_promotions: ['template_id', 'slot_id', 'source_page', 'source_site', 'source_instance', 'source_version', 'revision', 'prepared_by'],
} as const

export type TemplateAttestationKind = keyof typeof templateAttestationFields
type Value = string | number | null | undefined
export type TemplateAttestedRow<K extends TemplateAttestationKind> = Record<(typeof templateAttestationFields)[K][number], Value>
type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }> }

const text = (value: Value): string | null => {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new APIError('Attested values must be integers or text', 500)
    return String(value)
  }
  return value
}

/** `key_id:mac` for one row of `kind` in the given database generation and
 * transaction. Pure: also used by the SQL equivalence tests. */
export function templateAttestationValue<K extends TemplateAttestationKind>(key: AttestationKey, kind: K, instance: string, tx: string, row: TemplateAttestedRow<K>) {
  const fields = templateAttestationFields[kind].map(name => text((row as Record<string, Value>)[name]))
  return `${key.id}:${createHmac('sha256', key.secret).update(attestationMessage(kind, instance, tx, fields)).digest('hex')}`
}

/** Signs the next row of `kind` inserted on `db` (the same transaction). Call
 * immediately before that insert. Fails closed (503) without the key. */
export async function attestTemplate<K extends TemplateAttestationKind>(db: Executor, kind: K, row: TemplateAttestedRow<K>) {
  const key = attestationKey()
  if (!key) throw new APIError('Application attestation key unavailable', 503)
  const { rows: [context] } = await db.execute(sql`SELECT instance, tx FROM illapa_attestation_context()`) as { rows: { instance: string | null; tx: string }[] }
  if (!context?.instance) throw new APIError('Database attestation context unavailable', 503)
  await db.execute(sql`SELECT set_config('illapa.attestation', ${templateAttestationValue(key, kind, context.instance, context.tx, row)}, true)`)
}

/** The jsonb text PostgreSQL stores for `value` (what the guard signs over). */
export async function jsonbText(db: Executor, value: object | null): Promise<string | null> {
  if (value === null) return null
  const { rows: [row] } = await db.execute(sql`SELECT ${JSON.stringify(value)}::jsonb::text AS text`) as { rows: { text: string }[] }
  return row.text
}
