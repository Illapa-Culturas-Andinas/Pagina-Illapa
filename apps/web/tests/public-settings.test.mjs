import assert from 'node:assert/strict'
import test from 'node:test'
import { readPublicSettings } from '../src/adapters/public-settings.ts'

test('settings reads are per-site, reject cross-site responses and bypass persistent caching', async t => {
  const origin = 'https://cms.example.test'
  const response = siteId => ({ schemaVersion: 2, siteId, title: siteId, locale: 'pt', market: 'BR',
    logo: null, favicon: null, socialLinks: [], mainNavigation: [], footerNavigation: [], footerColumns: [] })
  let site = 'illapa-pt'
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.pathname, '/public/v2/settings')
    assert.equal(url.searchParams.get('siteId'), 'illapa-pt')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.redirect, 'error')
    return site ? Response.json(response(site)) : new Response(null, { status: 404 })
  })
  assert.deepEqual(await readPublicSettings('illapa-pt', 'pt', origin), response(site))
  site = 'illapa-es'
  assert.equal(await readPublicSettings('illapa-pt', 'pt', origin), null)
  site = null
  assert.equal(await readPublicSettings('illapa-pt', 'pt', origin), null)
  assert.equal(request.mock.callCount(), 3)
})
