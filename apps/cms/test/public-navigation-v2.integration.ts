
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, getPayload, type CollectionSlug } from 'payload'
import config from '../src/payload.config'
import { GET as categories } from '../src/app/public/v2/categories/route'
import { GET as components } from '../src/app/public/v2/components/route'
import { GET as listing } from '../src/app/public/v2/listing/route'
import { GET as route } from '../src/app/public/v2/route/route'
import { editorialCommand } from '../src/editorial/workflow'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { publicResponse } from '../src/public/http'
import { publicReadBudgetMs, publicSnapshot } from '../src/public/snapshot'
import { ownerFixture } from './owner-fixture'
import { PublicV2Client } from '../../../packages/contracts/public-v2.client'

const runtime = new URL(process.env.DATABASE_URL ?? '')
const owner = new URL(process.env.CMS_TEST_OWNER_DATABASE_URL ?? '')
assert.match(runtime.pathname, /^\/illapa_disposable_[a-f0-9]{32}$/)
assert.equal(runtime.hostname, '127.0.0.1')
assert.equal(runtime.username, 'illapa_app')
assert.equal(owner.username, 'illapa_owner')
assert.equal(owner.host, runtime.host)
assert.equal(owner.pathname, runtime.pathname)

type Handler = (request: Request) => Promise<Response>
const payload = await getPayload({ config })
const { pg } = payload.db as unknown as { pg: { Pool: new (options: { connectionString: string; max: number }) => typeof payload.db.pool } }
const ownerPool = new pg.Pool({ connectionString: owner.toString(), max: 2 })
const base = 'http://cms.example.test'
const siteId = 'illapa-en'
const allowlist = 'illapa-en,illapa-es,illapa-pt'
process.env.PUBLIC_READ_SITE_IDS = allowlist
const handlers: Record<string, Handler> = {
  '/public/v2/route': route, '/public/v2/categories': categories, '/public/v2/listing': listing, '/public/v2/components': components,
}
const requests: string[] = []
const consumer = new PublicV2Client(base, async url => {
  const request = new Request(url)
  const pathname = new URL(request.url).pathname
  requests.push(pathname)
  return handlers[pathname](request)
})
const get = (handler: Handler, params: Record<string, string> = {}) =>
  handler(new Request(base + '/?' + new URLSearchParams(params)))
const document = (path: string, site = siteId) => get(route, { siteId: site, path })
const tree = (site = siteId) => get(categories, { siteId: site })
const list = (category: string, extra: Record<string, string> = {}, site = siteId) =>
  get(listing, { siteId: site, category, ...extra })

try {
  assert.equal((await payload.db.pool.query('SELECT current_user')).rows[0].current_user, 'illapa_app')
  const password = randomBytes(24).toString('hex')
  const admin = { ...await provisionAdministrator(payload, 'ter13-admin@example.test', password), collection: 'users' as const }
  const makeUser = async (role: string) => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false,
    data: { email: `ter13-${role}@example.test`, password, role: 'member' } }), collection: 'users' as const })
  const editor = await makeUser('editor')
  const reviewer = await makeUser('reviewer')
  const publisher = await makeUser('publisher')
  const sites = new Map<string, number>()
  const call = async (user: typeof editor, collection: CollectionSlug, input: object) =>
    editorialCommand(await createLocalReq({ user }, payload), collection, payload.collections[collection].config.custom?.illapaEditorial.contentFields, input)
  const publish = async (collection: CollectionSlug, draft: Awaited<ReturnType<typeof call>>) => {
    const doc = { id: draft.id, expectedVersion: draft.version }
    await call(editor, collection, { ...doc, action: 'submit' })
    await call(reviewer, collection, { ...doc, action: 'approve' })
    return call(publisher, collection, { ...doc, action: 'publish' })
  }
  const create = (collection: CollectionSlug, content: object, site = siteId) =>
    call(editor, collection, { action: 'create', siteId: site, content })
  const category = (slug: string, content: object = {}, site = siteId) =>
    create('categories', { title: slug, slug, ...content }, site)
  const rich = { root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, children: [
    { type: 'text', version: 1, text: 'Introducción sintética', format: 0, detail: 0, mode: 'normal', style: '' },
  ] }] } }
  const page = (slug: string, content: object = {}, site = siteId) =>
    create('pages', { title: slug, slug, summary: 'Resumen sintético', body: rich, pageKind: 'generic',
      seo: { title: slug, description: 'SEO sintético', indexIntent: 'noindex' }, ...content }, site)

  for (const primaryLocale of ['en', 'es', 'pt'] as const) {
    const marketSite = 'illapa-' + primaryLocale
    const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false,
      data: { siteId: marketSite, name: marketSite, primaryLocale, market: 'global', status: 'active' } })
    sites.set(marketSite, site.id)
    for (const [user, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
      await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: site.id, role } })
    }
    await publish('pages', await page('Portada ' + primaryLocale, { pageKind: 'home', slug: undefined,
      sections: [{ blockType: 'heading', level: '2', text: 'Componente de portada ' + primaryLocale }] }, marketSite))
  }

  const root = await publish('categories', await category('destinos', { title: 'Destinos aprobados', description: 'Guías sintéticas' }))
  const child = await publish('categories', await category('cusco', { parent: Number(root.id) }))
  const empty = await publish('categories', await category('vacia', { parent: Number(root.id) }))
  await category('borrador', { parent: Number(root.id) })
  await publish('categories', await category('destinos', { title: 'Otros destinos' }, 'illapa-es'))
  await call(editor, 'categories', { action: 'edit', id: root.id, expectedVersion: root.version, content: { title: 'Título privado' } })

  const groups = { primaryCategory: Number(child.id) }
  const visible = await publish('pages', await page('a-primaria', { ...groups,
    sections: [{ blockType: 'heading', level: '2', text: 'Visible' }, { blockType: 'heading', level: '2', text: 'Oculto', hidden: true }] }))
  await call(editor, 'pages', { action: 'edit', id: visible.id, expectedVersion: visible.version, content: { title: 'Edición privada', categories: [Number(empty.id)] } })
  await publish('pages', await page('b-secundaria', { categories: [Number(child.id)] }))
  await page('c-borrador', groups)
  const synthetic = Number(process.env.TER13_SYNTHETIC_PAGES ?? 36)
  assert.ok(Number.isInteger(synthetic) && synthetic >= 32 && synthetic <= 100)
  for (let index = 0; index < synthetic; index++) {
    const slug = 'fixture-' + String(index).padStart(3, '0')
    await publish('pages', await page(slug, groups))
  }

  const { rows: [asset] } = await ownerFixture(ownerPool, async client => {
    const media = await client.query(`INSERT INTO media (site_id,rights_holder,license,rights_evidence,revision,state,author_id,manifest)
      VALUES ($1,'Fixture','Test','Test evidence',$2,'published',$3,'{}'::jsonb) RETURNING id`, [sites.get(siteId), randomUUID(), editor.id])
    await client.query("INSERT INTO media_locales (_parent_id,_locale,title,alt) VALUES ($1,'en','Figura','Figura')", [media.rows[0].id])
    return media
  })
  await publish('pages', await page('c-imagen', { ...groups, sections: [{ blockType: 'governed-image', heading: 'Figura', image: Number(asset.id) }] }))

  const home = await consumer.getRoute({ siteId, path: '/' })
  assert.equal(home.kind, 'page')
  assert.match(JSON.stringify(home), /Componente de portada en/)
  const pathname = '/destinos/cusco/a-primaria/'
  const approved = await consumer.getRoute({ siteId, path: pathname })
  assert.equal(approved.title, 'a-primaria')
  assert.deepEqual(approved.breadcrumbs.map(crumb => crumb.title), ['Portada en', 'Destinos aprobados', 'cusco', 'a-primaria'])
  assert.match(JSON.stringify(approved), /Visible/)
  assert.doesNotMatch(JSON.stringify(approved), /Oculto|privad/)
  const categoryPath = '/destinos/cusco/'
  const categoryRoute = await consumer.getRoute({ siteId, path: categoryPath })
  assert.equal(categoryRoute.kind, 'category')
  const categoryTree = await consumer.getCategories({ siteId })
  assert.deepEqual(categoryTree.categories, [{ pathname: '/destinos/', title: 'Destinos aprobados', children: [
    { pathname: categoryPath, title: 'cusco', children: [] }, { pathname: '/destinos/vacia/', title: 'vacia', children: [] },
  ] }])
  assert.ok((await consumer.getComponents()).components.length >= 13)
  assert.deepEqual((await consumer.getListing({ siteId, category: categoryPath, limit: 3 })).items.map(item => item.pathname),
    ['/b-secundaria/', pathname, '/destinos/cusco/c-imagen/'])
  const card = (await consumer.getListing({ siteId, category: categoryPath, limit: 3 })).items[2].image
  assert.match(card?.urls.card ?? '', /^\/public\/v1\/image\?/)
  assert.deepEqual((await consumer.getListing({ siteId, category: '/destinos/vacia/' })).items, [])

  const seen = []
  let cursor: string | undefined
  do {
    const result = await consumer.getListing({ siteId, category: categoryPath, limit: 7, cursor })
    seen.push(...result.items.map(item => item.pathname))
    assert.equal(result.hasMore, result.nextCursor !== null)
    cursor = result.nextCursor ?? undefined
  } while (cursor)
  assert.equal(seen.length, synthetic + 3)
  assert.deepEqual(seen, [...new Set(seen)].sort())
  const first = await consumer.getListing({ siteId, category: categoryPath, limit: 1 })
  assert.ok(first.nextCursor)
  const modified = (first.nextCursor.startsWith('A') ? 'B' : 'A') + first.nextCursor.slice(1)
  assert.equal((await list(categoryPath, { cursor: modified })).status, 400)
  assert.equal((await list('/destinos/vacia/', { cursor: first.nextCursor })).status, 400)
  assert.equal((await list(categoryPath, { limit: '26' })).status, 400)
  assert.equal((await document('/destinos/../')).status, 400)
  assert.equal((await get(components, { siteId })).status, 400)

  for (const response of [
    await document('/destinos/cusco/c-borrador/'), await document('/destinos/borrador/'), await document(pathname, 'illapa-es'),
    await document(pathname, 'illapa-de'), await tree('illapa-de'), await list(categoryPath, {}, 'illapa-de'),
    await list(categoryPath, {}, 'illapa-es'), await list('/destinos/borrador/'),
  ]) assert.equal(response.status, 404)
  assert.equal((await tree('illapa-es')).status, 200)

  await ownerFixture(ownerPool, client => client.query('INSERT INTO media_withdrawals (media_id,actor_id,reason) VALUES ($1,$2,$3)',
    [asset.id, publisher.id, 'Fixture de retiro']))
  assert.equal((await document('/destinos/cusco/c-imagen/')).status, 404)
  assert.ok(!(await consumer.getListing({ siteId, category: categoryPath })).items.some(item => item.pathname.endsWith('/c-imagen/')))

  // R2-3: the listing verifies each revision with its own stored algorithm, exactly
  // like the document read. Tampering is simulated by the owner on a disposable
  // database (triggers disabled in the fixture transaction only).
  const algorithm = async (documentId: string, value: string) => ownerFixture(ownerPool, async client => {
    await client.query('ALTER TABLE editorial_revisions DISABLE TRIGGER USER')
    await client.query(`UPDATE editorial_revisions SET fingerprint_algorithm = $2 WHERE collection = 'pages' AND document_id = $1
      AND version_id = (SELECT version_id FROM route_events WHERE collection = 'pages' AND document_id = $1 ORDER BY id DESC LIMIT 1)`, [documentId, value])
    await client.query('ALTER TABLE editorial_revisions ENABLE TRIGGER USER')
  })
  const parity = async (label: string, path: string, expected: number) => {
    assert.equal((await document(path)).status, expected, `${label}: document read`)
    assert.equal((await list(categoryPath)).status, expected, `${label}: listing`)
  }
  const secondary = (await payload.db.pool.query(`SELECT document_id FROM route_claims WHERE site_id = (SELECT id FROM sites WHERE site_id = $1)
    AND collection = 'pages' AND pathname = '/b-secundaria/' AND state = 'published'`, [siteId])).rows[0].document_id as string
  await algorithm(secondary, 'illapa-content/1')
  await parity('neutral version 1 evidence', '/b-secundaria/', 200)
  await algorithm(visible.id, 'illapa-content/1')
  await parity('version 1 evidence of a revision with composition values', pathname, 503)
  await assert.rejects(algorithm(visible.id, 'illapa-content/9'),
    (error: unknown) => !!error && typeof error === 'object' && 'code' in error && error.code === '23514',
    'PostgreSQL refuses an unsupported algorithm before it can become published evidence')
  await parity('rejected unsupported algorithm preserves the prior incompatible version 1 evidence', pathname, 503)
  for (const id of [secondary, visible.id]) await algorithm(id, 'illapa-content/2')
  await parity('valid version 2 evidence', pathname, 200)
  process.env.PUBLIC_READ_SITE_IDS = ' '
  for (const response of [await document('/'), await tree(), await list(categoryPath)]) assert.equal(response.status, 503)
  assert.equal((await get(components)).status, 200)
  process.env.PUBLIC_READ_SITE_IDS = allowlist

  let queryCount = 0
  const observed = new WeakSet<object>()
  payload.db.pool.on('acquire', client => {
    if (observed.has(client)) return
    observed.add(client)
    client.query = new Proxy(client.query, { apply(query, session, args) {
      queryCount++
      return Reflect.apply(query, session, args)
    } })
  })
  const benchmarks = {
    portada: () => consumer.getRoute({ siteId, path: '/' }),
    pagina: () => consumer.getRoute({ siteId, path: pathname }),
    categoria: async () => {
      await consumer.getRoute({ siteId, path: categoryPath })
      await consumer.getListing({ siteId, category: categoryPath })
    },
    arbol: () => consumer.getCategories({ siteId }),
    listado: () => consumer.getListing({ siteId, category: categoryPath, limit: 25 }),
  }
  for (const [name, run] of Object.entries(benchmarks)) {
    await run()
    const ms = [], sql = []
    const startHeap = process.memoryUsage().heapUsed
    let peakHeap = startHeap
    let reads = 0
    for (let sample = 0; sample < 12; sample++) {
      const started = performance.now()
      const before = queryCount
      requests.length = 0
      await run()
      peakHeap = Math.max(peakHeap, process.memoryUsage().heapUsed)
      ms.push(Math.round(performance.now() - started))
      sql.push(queryCount - before)
      reads = requests.length
    }
    ms.sort((a, b) => a - b)
    console.log(JSON.stringify({ name, reads, sql: [...new Set(sql)].sort((a, b) => a - b), p50ms: ms[5],
      p95ms: ms[11], sampledHeapDeltaBytes: peakHeap - startHeap }))
  }
  await publicSnapshot(payload, async ctx => {
    const isolation = await ctx.db.execute<{ transaction_isolation: string }>(sql`SHOW transaction_isolation`)
    const statement = await ctx.db.execute<{ statement_timeout: string }>(sql`SHOW statement_timeout`)
    assert.equal(isolation.rows[0].transaction_isolation, 'repeatable read')
    assert.equal(statement.rows[0].statement_timeout, '4s')
  })
  const started = performance.now()
  const stalled = await publicResponse(() => publicSnapshot(payload, ctx => ctx.bounded(new Promise<never>(() => {}))))
  const elapsedMs = Math.round(performance.now() - started)
  assert.equal(stalled.status, 503)
  assert.ok(elapsedMs >= publicReadBudgetMs - 100 && elapsedMs <= publicReadBudgetMs + 4000)
  assert.equal((await document('/')).status, 200)
  console.log(JSON.stringify({ deadlineMs: publicReadBudgetMs, elapsedMs, status: stalled.status }))
  console.log('TER-13 handlers, generated client and PostgreSQL passed')
} finally {
  await ownerPool.end()
  await payload.destroy()
}
