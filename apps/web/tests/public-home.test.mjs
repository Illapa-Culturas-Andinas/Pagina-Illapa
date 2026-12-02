import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { fetchPublicHome } from '../src/adapters/public-home.ts'

const site = { id: 'illapa-en', locale: 'en' }
const siteDTO = { siteId: site.id, locale: site.locale }
const home = { title: 'English home', summary: 'English summary', seo: { title: 'SEO title', description: 'SEO description' } }
const languages = [{ ...siteDTO, path: '/' }]
const result = { site: siteDTO, home, languages }
const fallback = { site: null, home: null, languages: [] }
const previous = process.env.CMS_BASE_URL
before(() => { process.env.CMS_BASE_URL = 'http://cms.example.test:3001' })
after(() => {
  if (previous === undefined) delete process.env.CMS_BASE_URL
  else process.env.CMS_BASE_URL = previous
})

test('the public request includes site and pathname in the cached URL', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'http://cms.example.test:3001')
    assert.equal(url.pathname, '/api/public/home')
    assert.equal(url.searchParams.get('siteId'), site.id)
    assert.equal(url.searchParams.get('pathname'), '/')
    assert.deepEqual(options.next, { revalidate: 60 })
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers, undefined)
    return Response.json(result)
  })
  assert.deepEqual(await fetchPublicHome(site, '/'), result)
  assert.equal(fetch.mock.callCount(), 1)
})

test('a missing home preserves other published languages', async (t) => {
  const empty = { site: siteDTO, home: null, languages: [{ siteId: 'illapa-es', locale: 'es', path: '/es/' }] }
  t.mock.method(console, 'warn', () => {})
  t.mock.method(globalThis, 'fetch', async () => Response.json(empty))
  assert.deepEqual(await fetchPublicHome(site, '/'), empty)
})

test('HTTP, network and invalid contract failures use a safe fallback', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const otherSite = { site: { siteId: 'illapa-es', locale: 'es' }, home, languages }
  const responses = [
    () => new Response('private-body-sentinel', { status: 503 }),
    () => new Response(null, { status: 204 }),
    () => Response.json(otherSite),
    () => Response.json({ ...result, home: { ...home, seo: {} } }),
    () => { throw new Error('private-network-sentinel') },
  ]
  t.mock.method(globalThis, 'fetch', async () => responses.shift()())
  for (let i = 0; i < 5; i++) assert.deepEqual(await fetchPublicHome(site, '/'), fallback)
  assert.deepEqual(warn.mock.calls.map(call => call.arguments),
    Array.from({ length: 5 }, () => ['[public home] CMS response unavailable for', 'illapa-en']))
})

test('an expired cached home waits for a fresh response and falls back during an outage', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const requests = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    if (options.cache === 'no-store') throw new Error('CMS stopped')
    return Response.json(result, { headers: { date: new Date(Date.now() - 61_000).toUTCString() } })
  })
  assert.deepEqual(await fetchPublicHome(site, '/'), fallback)
  assert.equal(requests.mock.callCount(), 2)
  assert.equal(requests.mock.calls[1].arguments[1].cache, 'no-store')
})
