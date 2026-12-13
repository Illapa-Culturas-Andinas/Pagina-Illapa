
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { fetchPublicHome } from '../src/adapters/public-home.ts'
import { readMarketListing, readMarketRoute } from '../src/adapters/public-market-route.ts'

const site = { id: 'illapa-en', locale: 'en' }
const registry = [
  { id: 'illapa-en', locale: 'en', legacyPrefix: '/' },
  { id: 'illapa-es', locale: 'es', legacyPrefix: '/es/' },
  { id: 'illapa-pt', locale: 'pt', legacyPrefix: '/pt/' },
]
const markets = registry.map(({ id: siteId, locale, legacyPrefix: path }) => ({ siteId, locale, path }))
const page = (siteId, pathname = '/') => ({
  schemaVersion: 2, kind: 'page', siteId, pathname, title: `Home ${siteId}`, summary: `Summary ${siteId}`,
  seo: { title: 'SEO', description: 'Description', indexIntent: 'noindex' },
  breadcrumbs: [], components: [{ type: 'heading', level: 2, text: 'Public component' }],
})
const previous = process.env.CMS_BASE_URL
before(() => { process.env.CMS_BASE_URL = 'http://cms.example.test:3001' })
after(() => {
  if (previous === undefined) delete process.env.CMS_BASE_URL
  else process.env.CMS_BASE_URL = previous
})
const siteOf = url => url.searchParams.get('siteId')
const notFound = () => Response.json({ error: { code: 'NOT_FOUND', message: 'Content unavailable' } }, { status: 404 })

test('the home adapter uses v2 route and immediately drops a withdrawn home', async t => {
  let withdrawn = false
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'http://cms.example.test:3001')
    assert.equal(url.pathname, '/public/v2/route')
    assert.equal(url.searchParams.get('path'), '/')
    assert.deepEqual([...url.searchParams.keys()].sort(), ['path', 'siteId'])
    assert.equal(options.cache, 'no-store')
    assert.equal(options.redirect, 'error')
    return withdrawn && siteOf(url) === site.id ? notFound() : Response.json(page(siteOf(url)))
  })
  assert.deepEqual(await fetchPublicHome(site, '/', registry), { home: page(site.id), failed: false, languages: markets })
  withdrawn = true
  assert.deepEqual(await fetchPublicHome(site, '/', registry), { home: null, failed: false, languages: markets.slice(1) })
  assert.equal(fetch.mock.callCount(), 6)
})

test('only the affected market loses its language when its contract is invalid or the CMS is down', async t => {
  for (const response of [
    () => new Response('private-body-sentinel', { status: 503 }),
    () => Response.json(page('illapa-unknown')),
    () => { throw new Error('private-network-sentinel') },
  ]) {
    t.mock.method(globalThis, 'fetch', async url => siteOf(url) === site.id ? response() : Response.json(page(siteOf(url))))
    assert.deepEqual(await fetchPublicHome(site, '/', registry), { home: null, failed: true, languages: markets.slice(1) })
    await assert.rejects(readMarketRoute(site.id, '/'), { message: 'El contenido publicado no está disponible' })
  }
})

test('invalid CMS configuration or an unknown market avoids network reads', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected request') })
  const unavailable = { home: null, failed: true, languages: [] }
  assert.deepEqual(await fetchPublicHome({ id: 'illapa-xx', locale: 'en' }, '/', registry), unavailable)
  for (const origin of ['', 'ftp://cms.example.test', 'http://user:secret@cms.example.test']) {
    process.env.CMS_BASE_URL = origin
    assert.deepEqual(await fetchPublicHome(site, '/', registry), unavailable)
  }
  process.env.CMS_BASE_URL = 'http://cms.example.test:3001'
  assert.equal(fetch.mock.callCount(), 0)
})

test('the actual market adapter consumes a category and its listing through the generated client', async t => {
  const category = '/destinos/'
  const categoryRoute = { ...page(site.id, category), kind: 'category', listing: { category } }
  const listing = { schemaVersion: 2, siteId: site.id, category, items: [], hasMore: false, nextCursor: null }
  const seen = []
  const cursor = 'YWJj.' + 'a'.repeat(43)
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.cache, 'no-store')
    seen.push([url.pathname, Object.fromEntries(url.searchParams)])
    if (url.pathname === '/public/v2/listing') return Response.json(listing)
    return url.searchParams.get('path') === category ? Response.json(categoryRoute) : notFound()
  })
  assert.deepEqual(await readMarketRoute(site.id, category), categoryRoute)
  assert.deepEqual(await readMarketListing(site.id, category, cursor), listing)
  assert.equal(await readMarketRoute(site.id, '/ausente/'), null)
  assert.deepEqual(seen, [
    ['/public/v2/route', { siteId: site.id, path: category }],
    ['/public/v2/listing', { siteId: site.id, category, cursor }],
    ['/public/v2/route', { siteId: site.id, path: '/ausente/' }],
  ])
})
