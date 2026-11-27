/** Deterministic SQL regression on the perf harness's synthetic fixture only.
 * Start with PERF_QUERY_ONLY=1 PERF_PER_MODEL=11 node perf/run.mjs.
 */
import assert from 'node:assert/strict'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { assertPerfURL, assertPerfIdentity } from '../perf/guard.mjs'

assertPerfURL(process.env.DATABASE_URL || '')
const payload = await getPayload({ config })
const pool = payload.db.pool
try {
  assertPerfIdentity((await pool.query("SELECT datname name,oid::integer,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()")).rows[0])
  const calls = async () => Number((await pool.query("SELECT coalesce(sum(calls),0)::float8 n FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query NOT ILIKE '%pg_stat%' ")).rows[0].n)
  const entry = (await pool.query("SELECT en.id FROM declarative_entries en JOIN sites s ON s.id=en.site_id WHERE s.site_id='perf-a' ORDER BY en.id LIMIT 1")).rows[0].id
  const cases: [string, number][] = [
    ['content?siteId=perf-a&pathname=%2Fpages%2F0000%2F', 16],
    ['content?siteId=perf-a&pathname=%2Ftours%2F0000%2F', 16],
    ['listing?siteId=perf-a&model=pages&limit=10', 45],
    ['listing?siteId=perf-a&model=categories&limit=10', 50],
    ['settings?siteId=perf-a', 65],
    ['term?siteId=perf-a&model=categories&slug=term-00', 14],
    ['records?siteId=perf-a&type=guide&limit=10', 14],
    [`record?siteId=perf-a&type=guide&id=${entry}`, 14],
  ]
  for (const [path, maximum] of cases) {
    const url = 'http://127.0.0.1:3102/public/v1/' + path
    await (await fetch(url)).arrayBuffer() // initialization excluded
    const before = await calls()
    const response = await fetch(url)
    await response.arrayBuffer()
    const actual = await calls() - before
    assert.equal(response.status, 200, path)
    assert.ok(actual <= maximum, `${path}: ${actual} SQL > ${maximum}`)
    console.log(JSON.stringify({ path, actual, maximum }))
  }
} finally { await payload.destroy() }
