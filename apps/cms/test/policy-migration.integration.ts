import assert from 'node:assert/strict'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { down, up } from '../src/migrations/20261126_221115_ter44_editorial_policies'

const payload = await getPayload({ config })
try {
  const req = await createLocalReq({}, payload)
  const rollback = new Error('End disposable rehearsal')
  await assert.rejects(payload.db.drizzle.transaction(async db => {
    await down({ db, req, payload }) // Includes the OID-bound disposable guard.
    const snapshots = sql`SELECT collection,document_id,version_id,content_hash FROM editorial_revisions
      ORDER BY collection,document_id,version_id`
    const legacy = (await db.execute(snapshots)).rows
    assert.ok(legacy.length > 0)
    await up({ db, req, payload })
    assert.deepEqual((await db.execute(snapshots)).rows, legacy)
    const submissions = await db.execute(sql`SELECT policy_id FROM editorial_events WHERE action='submit'`)
    assert.ok(submissions.rows.length > 0)
    assert.ok(submissions.rows.every(row => row.policy_id === null))
    throw rollback
  }), error => error === rollback)
} finally { await payload.destroy() }
