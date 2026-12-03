/** TER-42 publication migration: disposable rollback and upgrade rehearsal on a
 * populated, attested clone. Runs entirely inside one transaction that is rolled
 * back, after the OID-bound disposable guard of `down`.
 *
 * Proves: down removes the declarative workflow and exposure evidence and
 * restores the TER-44 schema; up adopts every existing record as a private draft,
 * exposes nothing, marks no field public, and leaves every approved editorial
 * snapshot fingerprint unchanged.
 */
import assert from 'node:assert/strict'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { declarativeFingerprint } from '../src/declarative/evidence'
import { down, up } from '../src/migrations/20261126_233411_ter42_declarative_publication'
import * as authority from '../src/migrations/20261127_100001_db_authority'
import * as identity from '../src/migrations/20261202_120000_identity_attestation'

const payload = await getPayload({ config })
try {
  const req = await createLocalReq({}, payload)
  const rollback = new Error('End disposable rehearsal')
  await assert.rejects(payload.db.drizzle.transaction(async db => {
    const approved = sql`SELECT collection, document_id, version_id, content_hash FROM editorial_revisions
      WHERE collection <> 'declarative-entries' ORDER BY collection, document_id, version_id`
    const before = (await db.execute(approved)).rows
    assert.ok(before.length > 0, 'populated clone with editorial snapshots required')
    const records = Number((await db.execute<{ total: number }>(sql`SELECT count(*)::integer AS total FROM declarative_entries`)).rows[0].total)
    assert.ok(records > 0, 'populated clone with declarative records required')

    // Later migrations first: the ledger authority triggers would refuse this down's deletions,
    // and the identity guard (TER-34) calls functions of the authority migration.
    await identity.down({ db, req, payload })
    await authority.down({ db, req, payload })
    await down({ db, req, payload }) // Includes the OID-bound disposable guard.
    const scalar = async (query: ReturnType<typeof sql>) => Object.values((await db.execute<Record<string, unknown>>(query)).rows[0])[0]
    assert.equal(await scalar(sql`SELECT to_regclass('public.declarative_exposures') IS NULL`), true)
    assert.equal(await scalar(sql`SELECT count(*)::integer FROM information_schema.columns WHERE table_name = 'declarative_definitions_attributes' AND column_name = 'is_public'`), 0)
    assert.equal(await scalar(sql`SELECT count(*)::integer FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'enum_editorial_policies_model' AND e.enumlabel = 'declarative-entries'`), 0)
    for (const table of ['editorial_events', 'editorial_resources', 'editorial_revisions']) {
      assert.equal(await scalar(sql`SELECT count(*)::integer FROM ${sql.raw(table)} WHERE collection = 'declarative-entries'`), 0, table)
    }
    assert.equal(await scalar(sql`SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'editorial_events_action_check'`),
      "CHECK ((action = ANY (ARRAY['create'::text, 'edit'::text, 'submit'::text, 'approve'::text, 'reject'::text, 'return'::text, 'publish'::text])))")
    assert.equal(await scalar(sql`SELECT to_regprocedure('public.illapa_declarative_entry_frozen()') IS NULL`), true)
    // Immutability triggers were re-enabled by down.
    assert.equal(await scalar(sql`SELECT count(*)::integer FROM pg_trigger WHERE tgname IN ('immutable_editorial_events', 'immutable_revisions', 'immutable_editorial_policies') AND tgenabled = 'O'`), 3)
    assert.deepEqual((await db.execute(approved)).rows, before, 'down keeps every approved editorial snapshot')

    await up({ db, req, payload })
    assert.deepEqual((await db.execute(approved)).rows, before, 'up keeps every approved editorial snapshot')
    assert.equal(await scalar(sql`SELECT count(*)::integer FROM declarative_exposures`), 0, 'nothing is exposed')
    assert.equal(await scalar(sql`SELECT count(*)::integer FROM declarative_definitions_attributes WHERE is_public`), 0, 'no field becomes public')
    assert.equal(await scalar(sql`SELECT count(*)::integer FROM editorial_events WHERE collection = 'declarative-entries'`), 0, 'no workflow event is invented')
    const adopted = (await db.execute<{ id: number; site_id: number; revision: number; definition_id: number; snapshot: unknown; state: string; version_id: string; content_hash: string }>(sql`
      SELECT e.id, e.site_id, e.revision::integer AS revision, ev.definition_id, ev.snapshot, r.state, r.version_id, v.content_hash
      FROM declarative_entries e
      JOIN declarative_events ev ON ev.collection = 'declarative-entries' AND ev.document_id = e.id AND ev.revision = e.revision::integer
      LEFT JOIN editorial_resources r ON r.collection = 'declarative-entries' AND r.document_id = e.id::text
      LEFT JOIN editorial_revisions v ON v.collection = 'declarative-entries' AND v.document_id = e.id::text AND v.version_id = r.version_id`)).rows
    assert.equal(adopted.length, records)
    for (const row of adopted) {
      assert.equal(row.state, 'draft', `record ${row.id} stays private`)
      assert.equal(row.version_id, String(row.revision))
      assert.equal(row.content_hash, declarativeFingerprint({ site: row.site_id, entry: row.id, revision: row.revision, definition: row.definition_id, values: row.snapshot }))
    }
    await authority.up({ db, req, payload })
    await identity.up({ db, req, payload })
    throw rollback
  }), error => error === rollback)
  console.log('TER-42 publication migration: disposable down/up rehearsal passed')
} finally { await payload.destroy() }
