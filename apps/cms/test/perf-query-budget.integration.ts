/** Deterministic SQL regression on the perf harness's synthetic fixture only.
 * Start with PERF_QUERY_ONLY=1 PERF_PER_MODEL=11 node perf/run.mjs.
 */
import assert from 'node:assert/strict'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { snapshotVersions } from '../src/public/read-cache'
import { publicSnapshot, type PublicContext } from '../src/public/snapshot'
import { assertPerfURL, assertPerfIdentity } from '../perf/guard.mjs'

assertPerfURL(process.env.DATABASE_URL || '')
const payload = await getPayload({ config })
const pool = payload.db.pool
try {
  assertPerfIdentity((await pool.query("SELECT datname name,oid::integer,shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()")).rows[0])
  // A serialization conflict retries the whole read: new transaction, new context
  // and no rows carried over from the abandoned attempt. Other errors do not retry.
  const conflict = () => Object.assign(new Error('serialization'), { cause: { code: '40001' } })
  const attempts: { ctx: PublicContext; cached: boolean }[] = []
  assert.equal(await publicSnapshot(payload, async ctx => {
    attempts.push({ ctx, cached: ctx.readCache !== undefined })
    await snapshotVersions(ctx, 'pages', ['1'])
    assert.equal(ctx.readCache!.versions.size, 1)
    if (attempts.length === 1) throw conflict()
    return 'retried'
  }), 'retried')
  assert.deepEqual(attempts.map(attempt => attempt.cached), [false, false], 'no cache across attempts')
  assert.notEqual(attempts[0].ctx, attempts[1].ctx)
  assert.notEqual(attempts[0].ctx.db, attempts[1].ctx.db, 'the retry reads in a new transaction')
  let tries = 0
  await assert.rejects(publicSnapshot(payload, async () => { tries++; throw conflict() }), /serialization/)
  assert.equal(tries, 3, 'bounded retries')
  tries = 0
  await assert.rejects(publicSnapshot(payload, async () => { tries++; throw new Error('other failure') }), /other failure/)
  assert.equal(tries, 1)
  console.log(JSON.stringify({ retry: 'serialization conflicts retry with a fresh snapshot' }))
  const calls = async () => Number((await pool.query("SELECT coalesce(sum(calls),0)::float8 n FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query NOT ILIKE '%pg_stat%' ")).rows[0].n)
  const entry = (await pool.query("SELECT en.id FROM declarative_entries en JOIN sites s ON s.id=en.site_id WHERE s.site_id='perf-a' ORDER BY en.id LIMIT 1")).rows[0].id
  // Pages listed in claim order: the last page walks every 50-row availability
  // batch before it, so its budget grows by one route batch (claims, native
  // versions, media) per 50 earlier documents. That per-batch cost is the
  // verification each skipped position needs. Returned items still have full
  // per-route projection. The negative media route is unavailable and must not
  // push the measured last page onto an empty page beyond the fixture pages.
  const { pages, claims } = (await pool.query("SELECT count(*) FILTER (WHERE c.pathname LIKE '/pages/%')::int pages,count(*)::int claims FROM route_claims c JOIN sites s ON s.id=c.site_id WHERE s.site_id='perf-a' AND c.collection='pages' AND c.state='published'")).rows[0]
  assert.ok(pages > 0, 'Seeded fixture pages required')
  const last = Math.max(1, Math.ceil(pages / 10)), batches = Math.ceil(claims / 50)
  const cases: [string, number][] = [
    ['content?siteId=perf-a&pathname=%2Fpages%2F0000%2F', 10],
    ['content?siteId=perf-a&pathname=%2Ftours%2F0000%2F', 10],
    ['listing?siteId=perf-a&model=pages&limit=10', 34],
    [`listing?siteId=perf-a&model=pages&page=${last}&limit=10`, 31 + 3 * batches],
    ['listing?siteId=perf-a&model=categories&limit=10', 12],
    ['settings?siteId=perf-a', 45],
    ['term?siteId=perf-a&model=categories&slug=term-00', 10],
    ['records?siteId=perf-a&type=guide&limit=10', 9],
    [`record?siteId=perf-a&type=guide&id=${entry}`, 9],
  ]
  for (const [path, maximum] of cases) {
    const url = 'http://127.0.0.1:3102/public/v1/' + path
    await (await fetch(url)).arrayBuffer() // initialization excluded
    const before = await calls()
    const response = await fetch(url)
    const body = await response.json()
    if (path === `listing?siteId=perf-a&model=pages&page=${last}&limit=10`) {
      assert.equal(body.items.length, pages - (last - 1) * 10, 'Measure a nonempty last fixture page')
      assert.equal(body.nextPage, null)
    }
    const actual = await calls() - before
    assert.equal(response.status, 200, path)
    assert.ok(actual <= maximum, `${path}: ${actual} SQL > ${maximum}`)
    console.log(JSON.stringify({ path, actual, maximum }))
  }
} finally { await payload.destroy() }
