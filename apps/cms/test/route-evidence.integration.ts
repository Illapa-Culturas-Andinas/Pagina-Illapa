import assert from 'node:assert/strict'
import type { Payload } from 'payload'

/** Real constraint errors must match SQLSTATE and constraint identity. A broken
 * connection, missing FK fixture or unrelated SQL error must fail this suite. */
export async function verifyRouteEvidence(payload: Payload, fixtureOwner = payload.db.pool) {
  const client = await fixtureOwner.connect()
  const count = await payload.db.pool.query('SELECT count(*) FROM route_events')
  try {
    await client.query('BEGIN')
    const base = (await client.query('SELECT * FROM route_events ORDER BY id LIMIT 1')).rows[0]
    assert.ok(base, 'A real publication with a valid native revision FK is required')
    const insert = (old: string | null, path: string, reason: string | null, decision: string | null, note: string | null) => client.query(
      `INSERT INTO route_events(site_id,collection,document_id,version_id,old_pathname,pathname,actor_id,reviewer_id,reason,decision,note)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [base.site_id, base.collection, base.document_id, base.version_id, old, path, base.actor_id, base.reviewer_id, reason, decision, note])
    for (const [reason, decision, note] of [
      [null, 'replace', 'Impact'], ['Reason', 'replace', null], ['', 'replace', 'Impact'], ['Reason', 'replace', ''],
      ['   ', 'replace', 'Impact'], ['Reason', 'replace', '   '], ['\t\n', 'replace', 'Impact'], ['Reason', 'replace', '\r\n'],
      ['Reason', null, 'Impact'], ['Reason', 'invalid', 'Impact'], [null, 'replace', null],
    ]) {
      await client.query('SAVEPOINT negative_case')
      await assert.rejects(() => insert('/before/', '/after/', reason, decision, note), (error: { code?: string; constraint?: string }) =>
        error.code === '23514' && ['route_events_change_evidence_check', 'route_events_decision_check'].includes(error.constraint ?? ''))
      await client.query('ROLLBACK TO SAVEPOINT negative_case')
    }
    await insert(null, '/first/', null, null, null)
    await insert('/same/', '/same/', null, null, null)
    for (const decision of ['replace', 'redirect-proposal']) await insert('/before/', '/after/', 'Reviewed reason', decision, 'Reviewed impact')
    for (const operation of ['UPDATE route_events SET note = \'tampered\' WHERE id=$1', 'DELETE FROM route_events WHERE id=$1']) {
      await client.query('SAVEPOINT immutable_case')
      await assert.rejects(() => client.query(operation, [base.id]), (error: { code?: string; message?: string }) =>
        error.code === '23514' && error.message === 'Editorial evidence is immutable')
      await client.query('ROLLBACK TO SAVEPOINT immutable_case')
    }
    console.log('B1 SQL: 11 invalid changes rejected with CHECK SQLSTATE 23514; initial/same-path/valid changes accepted; immutable UPDATE/DELETE rejected')
  } finally {
    await client.query('ROLLBACK'); client.release()
  }
  assert.equal((await payload.db.pool.query('SELECT count(*) FROM route_events')).rows[0].count, count.rows[0].count)
}
