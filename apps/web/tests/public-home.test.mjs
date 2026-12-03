import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { fetchPublicHome } from '../src/adapters/public-home.ts'

const site = { id: 'illapa-en', locale: 'en' }
const registry = [
  { id: 'illapa-en', locale: 'en', legacyPrefix: '/' },
  { id: 'illapa-es', locale: 'es', legacyPrefix: '/es/' },
  { id: 'illapa-pt', locale: 'pt', legacyPrefix: '/pt/' },
]
const markets = [
  { siteId: 'illapa-en', locale: 'en', path: '/' },
  { siteId: 'illapa-es', locale: 'es', path: '/es/' },
  { siteId: 'illapa-pt', locale: 'pt', path: '/pt/' },
]
const content = siteId => ({
  schemaVersion: 1, collection: 'pages', siteId, pathname: '/', title: `Home ${siteId}`, summary: `Summary ${siteId}`,
  body: { type: 'root' }, seo: { title: `SEO ${siteId}`, description: `Description ${siteId}`, indexIntent: 'index' },
  details: { pageKind: 'home', sections: [] },
})
const home = siteId => ({ title: `Home ${siteId}`, summary: `Summary ${siteId}`, seo: { title: `SEO ${siteId}`, description: `Description ${siteId}` } })
const fallback = { home: null, languages: [] }
const previous = process.env.CMS_BASE_URL
before(() => { process.env.CMS_BASE_URL = 'http://cms.example.test:3001' })
after(() => {
  if (previous === undefined) delete process.env.CMS_BASE_URL
  else process.env.CMS_BASE_URL = previous
})
const siteOf = url => url.searchParams.get('siteId')
const notFound = () => Response.json({ error: { code: 'NOT_FOUND' } }, { status: 404 })

test('every request reads the governed v1 content of one market root', async (t) => {
  const seen = []
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'http://cms.example.test:3001')
    assert.equal(url.pathname, '/public/v1/content')
    assert.equal(url.searchParams.get('pathname'), '/')
    assert.deepEqual([...url.searchParams.keys()].sort(), ['pathname', 'siteId'])
    assert.deepEqual(options.next, { revalidate: 60 })
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers, undefined)
    seen.push(siteOf(url))
    return Response.json(content(siteOf(url)))
  })
  assert.deepEqual(await fetchPublicHome(site, '/', registry), { home: home('illapa-en'), languages: markets })
  assert.equal(fetch.mock.callCount(), 3)
  assert.deepEqual(seen.sort(), ['illapa-en', 'illapa-es', 'illapa-pt'])
})

test('a market without a published home is absent from the languages', async (t) => {
  t.mock.method(console, 'warn', () => {})
  t.mock.method(globalThis, 'fetch', async url => siteOf(url) === 'illapa-es' ? notFound() : Response.json(content(siteOf(url))))
  const result = await fetchPublicHome(site, '/', registry)
  assert.deepEqual(result.languages.map(language => language.siteId), ['illapa-en', 'illapa-pt'])
  assert.deepEqual(result.home, home('illapa-en'))
})

test('a missing home keeps the other published languages', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  t.mock.method(globalThis, 'fetch', async url => siteOf(url) === 'illapa-en' ? notFound() : Response.json(content(siteOf(url))))
  assert.deepEqual(await fetchPublicHome(site, '/', registry), { home: null, languages: markets.slice(1) })
  assert.deepEqual(warn.mock.calls.map(call => call.arguments), [['[public home] No published home for', 'illapa-en']])
})

test('only the market root renders the home content', async (t) => {
  t.mock.method(console, 'warn', () => {})
  t.mock.method(globalThis, 'fetch', async url => Response.json(content(siteOf(url))))
  assert.deepEqual(await fetchPublicHome(site, '/guides/', registry), { home: null, languages: markets })
})

test('another market that fails only drops its language', async (t) => {
  t.mock.method(globalThis, 'fetch', async url => {
    if (siteOf(url) === 'illapa-pt') return new Response('private-body-sentinel', { status: 503 })
    return Response.json(content(siteOf(url)))
  })
  assert.deepEqual(await fetchPublicHome(site, '/', registry), { home: home('illapa-en'), languages: markets.slice(0, 2) })
})

test('HTTP, network and invalid contract failures of the current market keep the other languages', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const wrong = [
    () => new Response('private-body-sentinel', { status: 503 }),
    () => new Response(null, { status: 204 }),
    () => Response.json({ ...content('illapa-es') }),
    () => Response.json({ ...content('illapa-en'), collection: 'tours' }),
    () => Response.json({ ...content('illapa-en'), details: { pageKind: 'institutional', sections: [] } }),
    () => Response.json({ ...content('illapa-en'), seo: { title: '', description: 'x' } }),
    () => { throw new Error('private-network-sentinel') },
  ]
  for (const failure of wrong) {
    t.mock.method(globalThis, 'fetch', async url => siteOf(url) === 'illapa-en' ? failure() : Response.json(content(siteOf(url))))
    assert.deepEqual(await fetchPublicHome(site, '/', registry), { home: null, languages: markets.slice(1) })
  }
  assert.deepEqual(warn.mock.calls.map(call => call.arguments),
    wrong.map(() => ['[public home] CMS response unavailable for', 'illapa-en']))
})

test('an outage of every market returns the safe fallback', async (t) => {
  t.mock.method(console, 'warn', () => {})
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('CMS stopped') })
  assert.deepEqual(await fetchPublicHome(site, '/', registry), fallback)
})

test('an invalid CMS origin or an unknown market never reaches the network', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected request') })
  assert.deepEqual(await fetchPublicHome({ id: 'illapa-xx', locale: 'en' }, '/', registry), fallback)
  for (const origin of ['', 'ftp://cms.example.test', 'http://user:secret@cms.example.test']) {
    process.env.CMS_BASE_URL = origin
    assert.deepEqual(await fetchPublicHome(site, '/', registry), fallback)
  }
  process.env.CMS_BASE_URL = 'http://cms.example.test:3001'
  assert.equal(fetch.mock.callCount(), 0)
})

test('an expired cached home waits for a fresh response and falls back during an outage', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const requests = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.cache === 'no-store') throw new Error('CMS stopped')
    return Response.json(content(siteOf(url)), { headers: { date: new Date(Date.now() - 61_000).toUTCString() } })
  })
  assert.deepEqual(await fetchPublicHome(site, '/', registry), fallback)
  assert.equal(requests.mock.callCount(), 6)
  assert.ok(requests.mock.calls.filter(call => call.arguments[1].cache === 'no-store').length === 3)
})
