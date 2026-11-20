import assert from 'node:assert/strict'
import { createLocalReq, getPayload } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import config from '../src/payload.config'
import { transactionDB } from '../src/editorial/authority'
import { assertDisposableDown } from '../src/operations/disposableDatabase'
import { up, down } from '../src/migrations/20261120_200000_ter10_integrity'
import { verifyRouteEvidence } from './route-evidence.integration'

// Called by content-recovery.sh only on its OID-bound, expiring disposable clone.
const payload = await getPayload({ config })
const req = await createLocalReq({}, payload)
const transactionID = await payload.db.beginTransaction()
assert.ok(transactionID != null)
req.transactionID = transactionID
const db = await transactionDB(req)
const digestSQL = sql`SELECT md5(COALESCE(jsonb_agg(to_jsonb(e) ORDER BY id)::text, '[]')) AS digest FROM route_events e`
try {
  await assertDisposableDown(db)
  const before = (await db.execute<{ digest: string }>(digestSQL)).rows[0].digest
  await down({ db, payload, req })
  assert.equal((await db.execute<{ digest: string }>(digestSQL)).rows[0].digest, before, 'schema-only down retains historical events')
  await up({ db, payload, req })
  assert.equal((await db.execute<{ digest: string }>(digestSQL)).rows[0].digest, before, 'incremental upgrade retains historical events')
  await down({ db, payload, req })
  // This reproduces exactly what the old CHECK admitted. The test transaction
  // is always rolled back; immutable history is never repaired or deleted.
  const inserted = await db.execute(sql`INSERT INTO route_events(site_id,collection,document_id,version_id,old_pathname,pathname,actor_id,reviewer_id,reason,decision,note)
    SELECT site_id,collection,document_id,version_id,'/legacy-before/','/legacy-after/',actor_id,reviewer_id,NULL,'replace','impact' FROM route_events LIMIT 1 RETURNING id`)
  assert.equal(inserted.rows.length, 1)
  const incompatible = (await db.execute<{ digest: string }>(digestSQL)).rows[0].digest
  await assert.rejects(() => up({ db, payload, req }), /1 route_events.*ROUTE_EVIDENCE_MIGRATION.md.*Do not UPDATE, DELETE/)
  assert.equal((await db.execute<{ digest: string }>(digestSQL)).rows[0].digest, incompatible, 'failed upgrade leaves incompatible immutable data untouched')
  const state = await db.execute(sql`SELECT conname FROM pg_constraint WHERE conrelid='route_events'::regclass AND conname IN ('route_events_check','route_events_change_evidence_check')`)
  assert.deepEqual(state.rows.map(row => row.conname), ['route_events_check'], 'failed preflight retains the previous constraint')
  const trigger = await db.execute(sql`SELECT tgenabled FROM pg_trigger WHERE tgrelid='route_events'::regclass AND tgname='immutable_route_events'`)
  assert.equal(trigger.rows[0].tgenabled, 'O')
  await payload.db.rollbackTransaction(transactionID)
  req.transactionID = undefined
  await verifyRouteEvidence(payload)
  console.log('B1 migration: populated upgrade, non-destructive reversal, incompatible-history refusal and transactional rollback passed')
} finally {
  if (req.transactionID != null) await payload.db.rollbackTransaction(transactionID)
  await payload.destroy()
}
