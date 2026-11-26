import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { createLocalReq, getPayload, type TypedUser } from 'payload'
import sharp from 'sharp'
import config from '../src/payload.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { editorialCommand } from '../src/editorial/workflow'
import { uploadMedia, transitionMedia } from '../src/media/commands'
import { contentTypes, type ContentType } from '../src/collections/content/fields'
import { assertPerfURL, assertPerfIdentity } from './guard.mjs'

assertPerfURL(process.env.DATABASE_URL || '')
const payload = await getPayload({ config })
const pool = payload.db.pool
// Same OID-bound expiring marker as operations/disposableDatabase.ts. Its name
// regexp only permits illapa_disposable_<uuid>, incompatible with this assigned DB.
const identity = (await pool.query("SELECT datname name, oid::integer, shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()")).rows[0]
assertPerfIdentity(identity)
const count = Number(process.env.PERF_PER_MODEL || 110)
assert.ok(Number.isSafeInteger(count) && count >= (process.env.PERF_FAULT_ONLY === '1' ? 1 : 101) && count <= 2500, 'PERF_PER_MODEL must be 101..2500 (or 1..2500 for isolated fault check)')
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
type Doc = { id: string; version: string }
const req = (user: TypedUser) => createLocalReq({ user }, payload)
async function call(user: TypedUser, slug: string, input: unknown) {
  const fields = payload.collections[slug as ContentType].config.fields.filter(field => 'name' in field && !['site', '_status', 'id', 'createdAt', 'updatedAt'].includes(field.name)).map(field => 'name' in field ? field.name : '')
  return editorialCommand(await req(user), slug, fields, input)
}
async function seed() {
  assert.equal((await payload.count({ collection: 'users' })).totalDocs, 0, 'Fresh DB required; no reset is performed')
  const password = 'synthetic-performance-fixture-password'
  const admin = { ...await provisionAdministrator(payload, 'perf-admin@example.test', password), collection: 'users' as const }
  const users: TypedUser[] = []
  for (const role of ['editor', 'reviewer', 'publisher']) users.push({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false, data: { email: `perf-${role}@example.test`, password, role: 'member' } }), collection: 'users' })
  const [editor, reviewer, publisher] = users
  for (const siteId of ['perf-a', 'perf-b']) {
    const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId, name: siteId, primaryLocale: 'en', market: 'global', status: 'active' } })
    for (const [i, role] of (['editor', 'reviewer', 'publisher'] as const).entries()) await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: users[i].id, site: site.id, role } })
    const publish = async (slug: string, content: object) => {
      const doc = await call(editor, slug, { action: 'create', siteId, content }) as Doc
      for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) await call(user, slug, { action, id: doc.id, expectedVersion: doc.version })
      return Number(doc.id)
    }
    const image = await sharp({ create: { width: 1280, height: 720, channels: 3, background: '#447799' } }).png().toBuffer()
    const form = new FormData()
    for (const [key, value] of Object.entries({ siteId, title: 'Synthetic rectangle', alt: 'Blue synthetic rectangle', rightsHolder: 'Fixture generator', license: 'Synthetic test only', rightsEvidence: 'Generated with sharp' })) form.set(key, value)
    form.set('file', new Blob([new Uint8Array(image)], { type: 'image/png' }), 'fixture.png')
    const asset = await uploadMedia(await req(editor), form)
    for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) await transitionMedia(await req(user), asset.id, asset.revision, action)
    const terms: Record<string, number[]> = { categories: [], tags: [] }
    for (const slug of ['categories', 'tags']) for (let i = 0; i < 12; i++) terms[slug].push(await publish(slug, { title: `Synthetic ${slug} ${i}`, slug: `term-${String(i).padStart(2, '0')}`, description: 'Synthetic performance taxonomy', sortOrder: i, indexIntent: 'noindex', image: asset.id }))
    let destination: number | undefined
    const nav: { label: string; target: { relationTo: ContentType; value: number } }[] = []
    for (const type of ['destinations', 'experiences', 'tours', 'articles', 'pages'] as const) {
      for (let i = 0; i < count; i++) {
        const pathname = `/${type}/${String(i).padStart(4, '0')}/`
        const content = { title: `Synthetic ${type} ${i}`, pathname, summary: 'Synthetic benchmark fixture, no commercial offer', body: rich('Synthetic paragraph. '.repeat(60)),
          seo: { title: 'Synthetic fixture', description: 'Synthetic benchmark only', indexIntent: 'noindex' }, categories: [terms.categories[i % 12]], tags: [terms.tags[i % 12]],
          mediaReferences: [{ asset: asset.id, usage: 'gallery' }], ...(type !== 'destinations' ? { destinations: [destination] } : {}),
          ...(type === 'destinations' ? { geographicDescription: 'Synthetic location' } : {}),
          ...(type === 'experiences' ? { activityIdentity: pathname } : {}),
          ...(type === 'tours' ? { productIdentity: pathname, durationDays: 3, itinerary: [{ stage: 1, title: 'Synthetic stage', description: rich('Synthetic itinerary') }], faq: [{ question: 'Real offer?', answer: 'No' }] } : {}),
          ...(type === 'articles' ? { primaryTopic: 'Synthetic', searchIntent: 'Informational', authorName: 'Fixture generator', editorialKind: 'guide', sources: [{ label: 'Synthetic source', url: 'https://example.test/source', consultedAt: '2026-01-01T00:00:00.000Z' }] } : {}),
          ...(type === 'pages' ? { pageKind: 'commercial-hub', sections: [{ blockType: 'governed-image', heading: 'Synthetic image', image: asset.id }, { blockType: 'prose', heading: 'Synthetic prose', body: rich('Synthetic section') }] } : {}) }
        const id = await publish(type, content)
        if (type === 'destinations' && i === 0) destination = id
        if (i < 2) nav.push({ label: `${type} ${i}`, target: { relationTo: type, value: id } })
      }
      console.log('seeded', siteId, type, count)
    }
    await publish('site-settings', { title: `Synthetic ${siteId}`, tagline: 'Performance fixture', contactName: 'Fixture operator', contactEmail: 'perf@example.test', mainNavigation: nav, footerNavigation: nav.slice(0, 5), seoTitle: 'Synthetic site', seoDescription: 'Benchmark only', indexIntent: 'noindex' })
  }
  console.log('route claims', (await pool.query("SELECT site_id,collection,count(*) FROM route_claims WHERE state='published' GROUP BY site_id,collection ORDER BY site_id,collection")).rows)
}
const base = 'http://127.0.0.1:3102'
async function request(path: string) {
  const start = performance.now()
  try { const r = await fetch(base + path, { signal: AbortSignal.timeout(20000) }); const body = await r.arrayBuffer(); return { ms: performance.now() - start, status: r.status, bytes: body.byteLength } }
  catch { return { ms: performance.now() - start, status: 0, bytes: 0 } }
}
async function benchmark() {
  const n = Number(process.env.PERF_REQUESTS || 96)
  assert.ok(Number.isSafeInteger(n) && n >= 32 && n <= 10000)
  // This process is the only DB observer; its pg_stat queries are excluded.
  const calls = async () => Number((await pool.query("SELECT coalesce(sum(calls),0)::float8 n FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query NOT ILIKE '%pg_stat%' ")).rows[0].n)
  const endpoints: [string, string, number][] = []
  for (const site of ['perf-a', 'perf-b']) {
    const query = `siteId=${site}`
    for (const type of contentTypes) endpoints.push([`${site}/content/${type}`, `/public/v1/content?${query}&pathname=${encodeURIComponent(`/${type}/0000/`)}`, 200])
    for (const [label, page, limit] of [['first', 1, 10], ['middle', Math.ceil(count / 20), 10], ['last', Math.ceil(count / 10), 10], ['window', 100, 1], ['outside-window', 101, 1]] as const) endpoints.push([`${site}/listing/${label}`, `/public/v1/listing?${query}&model=pages&page=${page}&limit=${limit}`, label === 'outside-window' ? 400 : 200])
    endpoints.push([`${site}/listing/taxonomy`, `/public/v1/listing?${query}&model=categories&limit=10`, 200], [`${site}/settings`, `/public/v1/settings?${query}`, 200])
    const dto = await (await fetch(`${base}/public/v1/content?${query}&pathname=%2Fpages%2F0000%2F`)).json()
    endpoints.push([`${site}/image`, dto.details.sections[0].image.urls.card, 200])
    const window = await (await fetch(`${base}/public/v1/listing?${query}&model=pages&page=100&limit=1`)).json()
    assert.equal(window.truncated, true); assert.equal(window.nextPage, null); assert.equal(window.items.length, 1)
  }
  const rows = []
  for (const [name, path, expected] of endpoints) {
    await request(path) // warm route before sampling
    for (const concurrency of [1, 8, 32]) {
      const before = await calls(), start = performance.now()
      let issued = 0
      const results: Awaited<ReturnType<typeof request>>[] = []
      await Promise.all(Array.from({ length: concurrency }, async () => { while (issued++ < n) results.push(await request(path)) }))
      const elapsed = performance.now() - start, after = await calls()
      const times = results.map(r => r.ms).sort((a, b) => a - b)
      const percentile = (p: number) => Math.round(times[Math.ceil(times.length * p) - 1] * 100) / 100
      const row = { name, concurrency, requests: results.length, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), errors: results.filter(r => r.status !== expected).length, unavailable: results.filter(r => r.status === 503).length, sqlPerRequest: Math.round((after - before) / results.length * 100) / 100, rps: Math.round(results.length / elapsed * 1000) }
      rows.push(row); console.log(JSON.stringify(row))
    }
  }
  await faultCheck(rows, 'perf/results/report.json')
}
async function faultCheck(rows: unknown[] = [], output = 'perf/results/fault.json') {
  const warm = await Promise.all(Array.from({ length: 32 }, () => request('/public/v1/content?siteId=perf-a&pathname=%2Fpages%2F0000%2F')))
  assert.ok(warm.every(r => r.status === 200), 'Warm pool before baseline')
  // Payload 3.93's adapter retains one checked-out client for reconnect.
  // Observe its reservation on our identically configured adapter, before
  // acquiring the fixture locker; max=10 therefore leaves 9 request clients.
  const reserved = pool.totalCount - pool.idleCount
  const capacity = pool.options.max - reserved
  assert.ok(capacity > 0)
  const activity = async () => (await pool.query("SELECT state,wait_event_type,wait_event,count(*)::int FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() GROUP BY state,wait_event_type,wait_event")).rows
  const baseline = await activity()
  await writeFile(output, JSON.stringify({ node: process.version, countPerModel: count, sites: 2, rows, baseline, fault: 'not completed' }, null, 2))
  // A held table lock blocks activeSite's first SQL. 32 reads exceed the
  // production pool's usable capacity; no application settings are changed.
  const locker = await pool.connect()
  let fault
  try {
    await locker.query('BEGIN'); await locker.query('LOCK TABLE sites IN ACCESS EXCLUSIVE MODE')
    const pending = Promise.all(Array.from({ length: 32 }, () => request('/public/v1/content?siteId=perf-a&pathname=%2Fpages%2F0000%2F')))
    const samples: Awaited<ReturnType<typeof activity>>[] = []
    const deadline = Date.now() + 2500
    do {
      samples.push(await activity())
      if (samples.at(-1)!.filter(r => r.wait_event_type === 'Lock').reduce((sum, r) => sum + r.count, 0) >= capacity) break
      await new Promise(resolve => setTimeout(resolve, 50))
    } while (Date.now() < deadline)
    const results = await pending
    fault = { capacity, reserved, during: samples, results }
    await writeFile(output, JSON.stringify({ node: process.version, countPerModel: count, sites: 2, rows, baseline, fault }, null, 2))
    assert.ok(samples.some(sample => sample.filter(r => r.wait_event_type === 'Lock').reduce((sum, r) => sum + r.count, 0) >= capacity), 'Pool must be occupied by blocked requests')
    assert.ok(results.every(r => r.status === 503), 'All blocked and queued reads must fail closed')
    assert.ok(results.every(r => r.ms < 10000), 'Read budget plus scheduling allowance')
  } finally { await locker.query('ROLLBACK'); locker.release() }
  const recovery = await Promise.all(Array.from({ length: 32 }, () => request('/public/v1/content?siteId=perf-a&pathname=%2Fpages%2F0000%2F')))
  assert.ok(recovery.every(r => r.status === 200), 'Pool recovers')
  const after = await activity()
  assert.ok(!after.some(r => r.state === 'idle in transaction' || r.wait_event_type === 'Lock'), 'No leaked transaction or lock')
  const connections = (states: typeof baseline) => states.reduce((sum, r) => sum + r.count, 0)
  assert.ok(connections(after) <= connections(baseline) + 1, 'Only observer locker may add one idle connection')
  await writeFile(output, JSON.stringify({ node: process.version, countPerModel: count, sites: 2, rows, baseline, fault, recovery, after }, null, 2))
}
try { if (process.env.PERF_PHASE === 'seed') await seed(); else if (process.env.PERF_PHASE === 'fault') await faultCheck(); else if (process.env.PERF_PHASE === 'bench') await benchmark(); else throw new Error('PERF_PHASE must be seed, bench or fault') }
finally { await payload.destroy() }
