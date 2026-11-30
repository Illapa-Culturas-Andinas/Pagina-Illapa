/** TER-34 differential on the perf fixture only: the indexed related-route
 * statement in projectRoute returns exactly the rows of the former OR/LIKE
 * statement, for every published route of every site.
 * Run with the perf database up: pnpm exec payload run test/perf-related-equivalence.integration.ts
 */
import assert from 'node:assert/strict'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { assertPerfURL, assertPerfIdentity } from '../perf/guard.mjs'

assertPerfURL(process.env.DATABASE_URL || '')
const payload = await getPayload({ config })
const pool = payload.db.pool
const tail = `JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
    AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
  JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id
    AND r.version_id=e.version_id AND r.site_id=c.site_id`
const former = `SELECT c.collection,c.document_id,c.pathname,e.version_id,r.content_hash
  FROM route_claims c JOIN sites s ON s.id=c.site_id ${tail}
  WHERE c.site_id=$1 AND s.status='active' AND c.state='published'
  AND (EXISTS (SELECT 1 FROM content_links l WHERE l.collection=$2 AND l.document_id=$3
    AND l.slot='published' AND l.target_collection=c.collection AND l.target_id=c.document_id)
    OR c.pathname='/' OR c.pathname=$4 OR $4 LIKE c.pathname || '%')`
const current = `SELECT c.collection,c.document_id,c.pathname,e.version_id,r.content_hash
  FROM (SELECT site_id,collection,document_id,pathname FROM route_claims
      WHERE site_id=$1 AND state='published' AND pathname = ANY($4::text[])
    UNION
    SELECT c.site_id,c.collection,c.document_id,c.pathname FROM content_links l
      JOIN route_claims c ON c.collection=l.target_collection AND c.document_id=l.target_id
      WHERE c.site_id=$1 AND c.state='published'
      AND l.collection=$2 AND l.document_id=$3 AND l.slot='published') c
  JOIN sites s ON s.id=c.site_id ${tail}
  WHERE s.status='active'`
// Same derivation as projectRoute.
const prefixes = (pathname: string) => [...new Set(Array.from({ length: Math.min(pathname.length, 240) }, (_, at) => pathname.slice(0, at + 1))
  .filter(prefix => /^[\x21-\x7e]+$/.test(prefix)))]
const key = (rows: Record<string, unknown>[]) => rows.map(row => JSON.stringify(row)).sort()
try {
  assertPerfIdentity((await pool.query("SELECT datname name,oid::integer,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()")).rows[0])
  // Predicate equivalence over every stored pathname as candidate and as subject,
  // plus partial-segment prefixes: LIKE matches exactly the listed prefixes.
  const stored = (await pool.query<{ pathname: string }>('SELECT DISTINCT pathname FROM route_claims')).rows.map(row => row.pathname)
  const subjects = [...stored, '/', '/pages/', '/pages/0000/x/', '/pages/00/']
  const candidates = [...new Set([...stored, '/', '/pages/', '/pages/0', '/pages/00/', '/tours/'])]
  let pairs = 0
  for (const subject of subjects) {
    const { rows } = await pool.query<{ c: string; like: boolean }>('SELECT c, $1 LIKE c || \'%\' AS like FROM unnest($2::text[]) c', [subject, candidates])
    const listed = new Set(prefixes(subject))
    for (const row of rows) { assert.equal(row.like, listed.has(row.c), `${subject} vs ${row.c}`); pairs++ }
  }
  const owners = (await pool.query<{ site_id: number; collection: string; document_id: string; pathname: string }>(
    "SELECT site_id,collection,document_id,pathname FROM route_claims WHERE state='published' ORDER BY site_id,pathname")).rows
  assert.ok(owners.length > 0, 'fixture required')
  let compared = 0, linked = 0
  for (const owner of owners) {
    const parameters = [owner.site_id, owner.collection, owner.document_id, owner.pathname]
    const before = (await pool.query(former, parameters)).rows
    const after = (await pool.query(current, [...parameters.slice(0, 3), prefixes(owner.pathname)])).rows
    assert.deepEqual(key(after), key(before), `${owner.site_id} ${owner.pathname}`)
    compared++
    linked += before.length
  }
  console.log(JSON.stringify({ predicatePairs: pairs, routesCompared: compared, relatedRows: linked, identical: true }))
} finally { await payload.destroy() }
