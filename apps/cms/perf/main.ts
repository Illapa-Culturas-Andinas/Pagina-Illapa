import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'
import { writeFile, readFile } from 'node:fs/promises'
import { createLocalReq, getPayload, type TypedUser } from 'payload'
import sharp from 'sharp'
import { Pool } from 'pg'
import { declarativeCommand } from '../src/declarative/publication'
import config from '../src/payload.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { editorialCommand } from '../src/editorial/workflow'
import { uploadMedia, transitionMedia } from '../src/media/commands'
import { contentTypes, type ContentType } from '../src/collections/content/fields'
import { assertPerfURL, assertPerfIdentity } from './guard.mjs'

assertPerfURL(process.env.DATABASE_URL || '')
const payload = await getPayload({ config })
assert.equal(new URL(process.env.DATABASE_URL || '').username, 'illapa_app', 'The fixture application runs as illapa_app')
const observerURL = process.env.PERF_OBSERVER_DATABASE_URL
if (observerURL) assertPerfURL(observerURL)
const observer = observerURL ? new Pool({ connectionString: observerURL }) : null
const pool = observer ?? payload.db.pool
// Same OID-bound expiring marker as operations/disposableDatabase.ts. Its name
// regexp only permits illapa_disposable_<uuid>, incompatible with this assigned DB.
const identity = (await pool.query("SELECT datname name, oid::integer, shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()")).rows[0]
assertPerfIdentity(identity)
const count = Number(process.env.PERF_PER_MODEL || 110)
assert.ok(Number.isSafeInteger(count) && count >= (process.env.PERF_FAULT_ONLY === '1' || process.env.PERF_SMOKE === '1' || process.env.PERF_QUERY_ONLY === '1' ? 1 : 101) && count <= 2500, 'PERF_PER_MODEL must be 101..2500 (or 1..2500 for isolated fault check)')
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
  const governor = { ...await payload.create({ collection: 'users', user: admin, overrideAccess: false, data: { email: 'perf-governor@example.test', password, role: 'administrator' } }), collection: 'users' as const }
  // Site settings drafts need their own capability (TER-40): page presets never grant it.
  const settingsRole = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: 'Performance fixture site settings', scope: 'site', capabilities: ['settings.manage'] } })
  for (const siteId of ['perf-a', 'perf-b']) {
    const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId, name: siteId, primaryLocale: 'en', market: 'global', status: 'active' } })
    for (const [i, role] of (['editor', 'reviewer', 'publisher'] as const).entries()) await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: users[i].id, site: site.id, role } })
    await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: editor.id, site: site.id, authorizationRole: settingsRole.id } })
    for (let version = 1; version <= 2; version++) {
      const definition = await payload.create({ collection: 'declarative-definitions', user: admin, overrideAccess: false,
        data: { site: site.id, key: 'guide', version, label: 'Synthetic guide', attributes: [
          { key: 'title', label: 'Title', type: 'text', required: true, isPublic: true },
          { key: 'days', label: 'Days', type: 'integer', isPublic: true },
          { key: 'internal', label: 'Internal', type: 'textarea' }] } })
      await payload.create({ collection: 'declarative-exposures', user: governor, overrideAccess: false,
        data: { definition: definition.id, decision: 'enable', reason: 'Synthetic performance fixture' } })
      for (let i = 0; i < count; i++) {
        const entry = await payload.create({ collection: 'declarative-entries', user: editor, overrideAccess: false,
          data: { definition: definition.id, values: { title: `Synthetic ${version}/${i}`, days: 3, internal: 'Private fixture' } } })
        for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const)
          await declarativeCommand(await req(user), { action, id: entry.id, expectedRevision: entry.revision })
      }
    }
    console.log('seeded declarative', siteId, count * 2)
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
        // New menu links may only target pages or categories (TER-40): same ten links, all pages.
        if (type === 'pages' && i < 10) nav.push({ label: `${type} ${i}`, target: { relationTo: type, value: id } })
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
async function extendFixture() {
  const actors = await payload.find({ collection: 'users', overrideAccess: true, limit: 10 })
  const actor = (role: string) => ({ ...actors.docs.find(user => user.email === `perf-${role}@example.test`)!, collection: 'users' as const })
  const editor = actor('editor'), reviewer = actor('reviewer'), publisher = actor('publisher')
  for (const siteId of ['perf-a', 'perf-b']) {
    const site = (await pool.query('SELECT id FROM sites WHERE site_id=$1', [siteId])).rows[0].id
    const original = (await payload.find({ collection: 'pages', overrideAccess: true, depth: 0, where: { site: { equals: site }, pathname: { equals: '/pages/0000/' } } })).docs[0]
    const fields = payload.collections.pages.config.custom?.illapaEditorial.contentFields as string[]
    const content = Object.fromEntries(fields.map(field => [field, Reflect.get(original, field)]))
    const image = (await pool.query('SELECT id FROM media WHERE site_id=$1 ORDER BY id LIMIT 1', [site])).rows[0].id
    const target = { relationTo: 'pages', value: original.id }
    content.sections = [{ blockType: 'governed-image', heading: 'Image', image }, { blockType: 'prose', heading: 'Text', body: rich('Synthetic text') },
      { blockType: 'hero', heading: 'Hero', image, text: 'Synthetic' }, { blockType: 'cta', heading: 'CTA', label: 'Read', target },
      { blockType: 'gallery', heading: 'Gallery', items: [{ image, caption: 'Synthetic' }] }, { blockType: 'selection', heading: 'Selection', items: [target] }]
    const proof = (await pool.query("SELECT version_id FROM editorial_resources WHERE collection='pages' AND document_id=$1", [String(original.id)])).rows[0]
    const edited = await call(editor, 'pages', { action: 'edit', id: String(original.id), expectedVersion: proof.version_id, content }) as Doc
    for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) await call(user, 'pages', { action, id: edited.id, expectedVersion: edited.version })
    await call(editor, 'pages', { action: 'create', siteId, content: { ...content, pathname: '/negative/draft/' } })
    const form = new FormData()
    for (const [key, value] of Object.entries({ siteId, title: 'Withdrawal fixture', alt: 'Synthetic', rightsHolder: 'Fixture', license: 'Synthetic', rightsEvidence: 'Synthetic fixture' })) form.set(key, value)
    form.set('file', new Blob([new Uint8Array(await sharp({ create: { width: 1280, height: 720, channels: 3, background: '#447799' } }).png().toBuffer())], { type: 'image/png' }), 'negative.png')
    const asset = await uploadMedia(await req(editor), form)
    for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) await transitionMedia(await req(user), asset.id, asset.revision, action)
    const negative = await call(editor, 'pages', { action: 'create', siteId, content: { ...content, pathname: '/negative/media/', mediaReferences: [{ asset: asset.id, usage: 'gallery' }], sections: [] } }) as Doc
    for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) await call(user, 'pages', { action, id: negative.id, expectedVersion: negative.version })
    await transitionMedia(await req(publisher), asset.id, asset.revision, 'withdraw', 'Performance negative fixture')
    const definition = (await pool.query('SELECT id FROM declarative_definitions WHERE site_id=$1 ORDER BY id DESC LIMIT 1', [site])).rows[0].id
    const entry = await payload.create({ collection: 'declarative-entries', user: editor, overrideAccess: false, data: { definition, values: { title: 'Withdrawal fixture' } } })
    for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish'], [publisher, 'withdraw']] as const) await declarativeCommand(await req(user), { action, id: entry.id, expectedRevision: entry.revision })
    await writeFile(`perf/results/${siteId}-withdrawn.json`, JSON.stringify({ id: entry.id }))
    for (const model of ['tours', 'site-settings'] as const) {
      const doc = (await payload.find({ collection: model, overrideAccess: true, depth: 0, where: { site: { equals: site } }, sort: 'id', limit: 1 })).docs[0]
      const names = payload.collections[model].config.custom?.illapaEditorial.contentFields as string[]
      const data = Object.fromEntries(names.map(field => [field, Reflect.get(doc, field)]))
      if (model === 'tours') data.cta = { label: 'Ask', commercialReference: 'fixture', verificationEvidence: 'Synthetic only' }
      else {
        data.logo = image
        data.mainNavigation = (data.mainNavigation as Record<string, unknown>[]).map((row, index) => index ? row : { ...row, subItems: [{ label: 'Child', target }] })
      }
      const revision = (await pool.query('SELECT version_id FROM editorial_resources WHERE collection=$1 AND document_id=$2', [model, String(doc.id)])).rows[0]
      const saved = await call(editor, model, { action: 'edit', id: String(doc.id), expectedVersion: revision.version_id, content: data }) as Doc
      for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) await call(user, model, { action, id: saved.id, expectedVersion: saved.version })
    }
  }
}
async function benchmark() {
  if (process.env.PERF_LABEL !== 'after' && process.env.PERF_FIXTURE_EXTENDED !== '1') await extendFixture()
  const execute = promisify(execFile)
  const resourceSamples: unknown[] = []
  const resources = async (batch?: { name: string; concurrency: number }) => {
    const [postgres, node] = await Promise.all([
      execute('docker', ['stats', '--no-stream', '--format', '{{json .}}', 'illapa-perf-pg']),
      execute('powershell.exe', ['-NoProfile', '-Command', '$cmsProcessId=(Get-NetTCPConnection -LocalPort 3102 -State Listen | Select-Object -First 1).OwningProcess; Get-Process -Id $cmsProcessId | Select-Object Id,CPU,WorkingSet64,PrivateMemorySize64 | ConvertTo-Json -Compress'])])
    const connections = (await pool.query("SELECT state,wait_event_type,count(*)::int n FROM pg_stat_activity WHERE datname=current_database() GROUP BY 1,2")).rows
    resourceSamples.push({ ...batch, connections, at: new Date().toISOString(), postgres: JSON.parse(postgres.stdout), node: JSON.parse(node.stdout) })
    await writeFile(`perf/results/${process.env.PERF_LABEL || 'before'}-resources.json`, JSON.stringify(resourceSamples, null, 2))
  }
  await resources()
  const n = Number(process.env.PERF_REQUESTS || 96)
  assert.ok(Number.isSafeInteger(n) && n >= 32 && n <= 10000)
  // This process is the only DB observer; its pg_stat queries are excluded.
  const calls = async () => Number((await pool.query("SELECT coalesce(sum(calls),0)::float8 n FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query NOT ILIKE '%pg_stat%' ")).rows[0].n)
  const endpoints: [string, string, number][] = []
  for (const site of ['perf-a', 'perf-b']) {
    const query = `siteId=${site}`
    for (const type of contentTypes) endpoints.push([`${site}/content/${type}`, `/public/v1/content?${query}&pathname=${encodeURIComponent(`/${type}/0000/`)}`, 200])
    for (const [label, page, limit] of [['first', 1, 10], ['middle', Math.ceil(count / 20), 10], ['last', Math.ceil(count / 10), 10], ['window', 100, 1], ['outside-window', 101, 1]] as const) endpoints.push([`${site}/listing/${label}`, `/public/v1/listing?${query}&model=pages&page=${page}&limit=${limit}`, label === 'outside-window' ? 400 : 200])
    const entry = (await pool.query('SELECT en.id FROM declarative_entries en JOIN sites s ON s.id=en.site_id WHERE s.site_id=$1 ORDER BY en.id LIMIT 1', [site])).rows[0].id
    endpoints.push([`${site}/records`, `/public/v1/records?${query}&type=guide&limit=10`, 200],
      [`${site}/record`, `/public/v1/record?${query}&type=guide&id=${entry}`, 200],
      [`${site}/term`, `/public/v1/term?${query}&model=categories&slug=term-00`, 200])
    endpoints.push([`${site}/listing/taxonomy`, `/public/v1/listing?${query}&model=categories&limit=10`, 200], [`${site}/settings`, `/public/v1/settings?${query}`, 200])
    const dto = await (await fetch(`${base}/public/v1/content?${query}&pathname=%2Fpages%2F0000%2F`)).json()
    endpoints.push([`${site}/image`, dto.details.sections[0].image.urls.card, 200])
    if (count >= 101) {
    const window = await (await fetch(`${base}/public/v1/listing?${query}&model=pages&page=100&limit=1`)).json()
    assert.equal(window.truncated, true); assert.equal(window.nextPage, null); assert.equal(window.items.length, 1)
    }
  }
  const captures = []
  for (const site of ['perf-a', 'perf-b']) {
    const withdrawn = JSON.parse(await readFile(`perf/results/${site}-withdrawn.json`, 'utf8'))
    const foreign = (await pool.query('SELECT en.id FROM declarative_entries en JOIN sites s ON s.id=en.site_id WHERE s.site_id<>$1 ORDER BY en.id LIMIT 1', [site])).rows[0].id
    endpoints.push([`${site}/draft`, `/public/v1/content?siteId=${site}&pathname=%2Fnegative%2Fdraft%2F`, 404],
      [`${site}/withdrawn-media`, `/public/v1/content?siteId=${site}&pathname=%2Fnegative%2Fmedia%2F`, 404],
      [`${site}/withdrawn`, `/public/v1/record?siteId=${site}&type=guide&id=${withdrawn.id}`, 404],
      [`${site}/foreign-record`, `/public/v1/record?siteId=${site}&type=guide&id=${foreign}`, 404])
  }
  endpoints.push(['other-site', '/public/v1/content?siteId=unknown&pathname=%2Fpages%2F0000%2F', 404])
  for (const [name, path, expected] of endpoints) {
    const response = await fetch(base + path)
    assert.equal(response.status, expected)
    captures.push({ name, status: response.status, body: Buffer.from(await response.arrayBuffer()).toString('base64') })
  }
  const proof = (await pool.query("SELECT r.* FROM editorial_revisions r JOIN route_claims c ON c.collection=r.collection AND c.document_id=r.document_id AND c.site_id=r.site_id JOIN route_events e ON e.collection=c.collection AND e.document_id=c.document_id AND e.version_id=r.version_id WHERE c.pathname='/pages/0000/' ORDER BY e.id DESC LIMIT 1")).rows[0]
  const changeHash = async (hash: string) => {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('ALTER TABLE editorial_revisions DISABLE TRIGGER USER')
      await client.query('UPDATE editorial_revisions SET content_hash=$1 WHERE collection=$2 AND document_id=$3 AND version_id=$4', [hash, proof.collection, proof.document_id, proof.version_id])
      await client.query('ALTER TABLE editorial_revisions ENABLE TRIGGER USER')
      await client.query('COMMIT')
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  }
  const proofSite = (await pool.query('SELECT site_id FROM sites WHERE id=$1', [proof.site_id])).rows[0].site_id
  try {
    await changeHash('0'.repeat(64))
    const response = await fetch(`${base}/public/v1/content?siteId=${proofSite}&pathname=%2Fpages%2F0000%2F`)
    assert.equal(response.status, 503)
    captures.push({ name: 'tampered-evidence', status: response.status, body: Buffer.from(await response.arrayBuffer()).toString('base64') })
  } finally { await changeHash(proof.content_hash) }
  const capturePath = `perf/results/${process.env.PERF_LABEL || 'before'}-responses.json`
  await writeFile(capturePath, JSON.stringify(captures, null, 2))
  if (process.env.PERF_LABEL === 'after') assert.deepEqual(captures, JSON.parse(await readFile('perf/results/before-responses.json', 'utf8')), 'Same-fixture byte differential')
  if (process.env.PERF_CAPTURE_ONLY === '1') return // differential only, no matrix
  if (process.env.PERF_SMOKE === '1') { await faultCheck(); return }
  await pool.query('ANALYZE')
  const explain = await pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT c.pathname FROM route_claims c WHERE c.site_id=(SELECT id FROM sites WHERE site_id='perf-a') AND c.collection='pages' AND c.state='published' ORDER BY c.pathname COLLATE "C" LIMIT 50`)
  const routePlan = await pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT c.pathname,c.document_id,e.version_id,r.content_hash FROM route_claims c
    LEFT JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection
      AND document_id=c.document_id AND pathname=c.pathname ORDER BY id DESC LIMIT 1) e ON true
    LEFT JOIN editorial_revisions r ON r.collection=c.collection AND r.document_id=c.document_id AND r.version_id=e.version_id AND r.site_id=c.site_id
    WHERE c.site_id=(SELECT id FROM sites WHERE site_id='perf-a') AND c.collection='pages'
    AND c.state='published' AND c.pathname COLLATE "C" > '' COLLATE "C" ORDER BY c.pathname COLLATE "C" LIMIT 50`)
  const recordsPlan = await pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    WITH publication AS (SELECT DISTINCT ON (e.document_id) e.document_id,e.version_id,e.action FROM editorial_events e
    JOIN editorial_resources r ON r.collection=e.collection AND r.document_id=e.document_id AND r.site_id=(SELECT id FROM sites WHERE site_id='perf-a')
    WHERE e.collection='declarative-entries' AND e.action IN ('publish','withdraw','archive') ORDER BY e.document_id,e.id DESC)
    SELECT en.id,p.version_id,ev.snapshot,rv.content_hash FROM publication p
    JOIN declarative_entries en ON en.id::text=p.document_id AND en.site_id=(SELECT id FROM sites WHERE site_id='perf-a')
    JOIN declarative_events ev ON ev.collection='declarative-entries' AND ev.document_id=en.id AND ev.revision::text=p.version_id
    JOIN declarative_definitions d ON d.id=ev.definition_id AND d.site_id=en.site_id
    JOIN editorial_revisions rv ON rv.collection='declarative-entries' AND rv.document_id=p.document_id AND rv.version_id=p.version_id
    WHERE p.action='publish' AND ev.definition_id IN (SELECT id FROM declarative_definitions WHERE site_id=en.site_id AND key='guide') ORDER BY en.id LIMIT 11`)
  await writeFile(`perf/results/${process.env.PERF_LABEL || 'before'}-explain.json`, JSON.stringify({ window: explain.rows, route: routePlan.rows, records: recordsPlan.rows }, null, 2))
  await pool.query('SELECT pg_stat_statements_reset()')
  const rows = []
  for (const [name, path, expected] of endpoints.filter(([, , expected]) => expected !== 404)) {
    await request(path) // warm route before sampling
    for (const concurrency of [1, 8, 32]) {
      const before = await calls(), start = performance.now()
      let sampling = true
      const sampled = (async () => { while (sampling) await resources({ name, concurrency }) })()
      let issued = 0
      const results: Awaited<ReturnType<typeof request>>[] = []
      await Promise.all(Array.from({ length: concurrency }, async () => { while (issued++ < n) results.push(await request(path)) }))
      const elapsed = performance.now() - start, after = await calls()
      sampling = false
      await sampled
      const times = results.map(r => r.ms).sort((a, b) => a - b)
      const percentile = (p: number) => Math.round(times[Math.ceil(times.length * p) - 1] * 100) / 100
      const row = { name, concurrency, requests: results.length, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), errors: results.filter(r => r.status !== expected).length, unavailable: results.filter(r => r.status === 503).length, activeConnections: (await pool.query("SELECT count(*)::int n FROM pg_stat_activity WHERE datname=current_database() AND state='active'")).rows[0].n, sqlPerRequest: Math.round((after - before) / results.length * 100) / 100, rps: Math.round(results.length / elapsed * 1000) }
      rows.push(row); console.log(JSON.stringify(row))
      await writeFile(`perf/results/${process.env.PERF_LABEL || 'before'}-partial.json`, JSON.stringify({ countPerModel: count, rows, complete: false }, null, 2))
    }
  }
  const repeated = await pool.query("SELECT query,calls,total_exec_time,rows,shared_blks_hit,shared_blks_read FROM pg_stat_statements WHERE query NOT ILIKE '%pg_stat%' ORDER BY calls DESC LIMIT 30")
  await writeFile(`perf/results/${process.env.PERF_LABEL || 'before'}-sql.json`, JSON.stringify(repeated.rows, null, 2))
  await faultCheck(rows, `perf/results/${process.env.PERF_LABEL || 'before'}-report.json`)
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
  const activity = async () => (await pool.query("SELECT state,wait_event_type,wait_event,count(*)::int,max(extract(epoch FROM (clock_timestamp()-xact_start))) AS oldest_transaction_seconds FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() GROUP BY state,wait_event_type,wait_event")).rows
  // Per-backend view of connections that do not belong to this observer's pool
  // (pg exposes each client's backend pid): identifies the CMS server's
  // reserved client, blocked readers, and any idle checked-out client.
  const observerPids = () => ((pool as unknown as { _clients: { processID?: number }[] })._clients ?? []).flatMap(client => client.processID ? [client.processID] : [])
  const serverBackends = async () => (await pool.query(`SELECT pid,state,wait_event_type,left(regexp_replace(query,'[[:space:]]+',' ','g'),60) AS last_query,
    round(extract(epoch FROM clock_timestamp()-backend_start)::numeric,1) AS backend_s,round(extract(epoch FROM clock_timestamp()-state_change)::numeric,1) AS state_s
    FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend' AND NOT (pid = ANY($1::int[])) ORDER BY pid`, [observerPids()])).rows
  const baseline = await activity()
  const serverBefore = await serverBackends()
  await writeFile(output, JSON.stringify({ node: process.version, countPerModel: count, sites: 2, rows, baseline, fault: 'not completed' }, null, 2))
  // A held table lock blocks activeSite's first SQL. 32 reads exceed the
  // production pool's usable capacity; no application settings are changed.
  const locker = await pool.connect()
  let fault
  const verificationErrors: string[] = []
  const verify = (condition: boolean, message: string) => { if (!condition) verificationErrors.push(message) }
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
    const serverDuring = await serverBackends()
    const results = await pending
    fault = { capacity, reserved, during: samples, serverBefore, serverDuring, results }
    await writeFile(output, JSON.stringify({ node: process.version, countPerModel: count, sites: 2, rows, baseline, fault }, null, 2))
    verify(samples.some(sample => sample.filter(r => r.wait_event_type === 'Lock').reduce((sum, r) => sum + r.count, 0) >= capacity), 'Pool must be occupied by blocked requests')
    verify(results.every(r => r.status === 503), 'All blocked and queued reads must fail closed')
    verify(results.every(r => r.ms < 10000), 'Read budget plus scheduling allowance')
  } finally { await locker.query('ROLLBACK'); locker.release() }
  const recovery = await Promise.all(Array.from({ length: 32 }, () => request('/public/v1/content?siteId=perf-a&pathname=%2Fpages%2F0000%2F')))
  verify(recovery.every(r => r.status === 200), 'Pool recovers')
  const after = await activity()
  verify(!after.some(r => r.state === 'idle in transaction' || r.wait_event_type === 'Lock'), 'No leaked transaction or lock')
  const connections = (states: typeof baseline) => states.reduce((sum, r) => sum + r.count, 0)
  verify(connections(after) <= connections(baseline) + 1, 'Only observer locker may add one idle connection')
  await writeFile(output, JSON.stringify({ node: process.version, countPerModel: count, sites: 2, rows, baseline, fault, recovery, after, verificationErrors }, null, 2))
  assert.equal(verificationErrors.length, 0, verificationErrors.join('; '))
}
try { if (process.env.PERF_PHASE === 'seed') await seed(); else if (process.env.PERF_PHASE === 'extend') await extendFixture(); else if (process.env.PERF_PHASE === 'fault') await faultCheck(); else if (process.env.PERF_PHASE === 'bench') await benchmark(); else throw new Error('PERF_PHASE must be seed, extend, bench or fault') }
finally { if (observer) await observer.end(); await payload.destroy() }
