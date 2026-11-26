import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseListingQuery, parseSettingsQuery } from '../src/public/query.ts'
import { isPublicListingV1, isPublicSettingsV1 } from '../src/public/catalog-contract.ts'

const url = 'http://example.test/?siteId=fixture'
test('listing accepts only bounded page parameters and explicit model and taxonomy filters', () => {
  assert.deepEqual(parseListingQuery(url + '&model=articles&tag=inca', 'fixture'), {
    siteId: 'fixture', model: 'articles', tag: 'inca', category: null, related: null, page: 1, limit: 10,
  })
  assert.equal(parseListingQuery(url + '&model=articles&page=100', 'fixture').page, 100)
  for (const suffix of ['&model=users', '&model=pages&model=tours', '&model=articles&limit=26',
    '&model=tours&page=1e4', '&model=tours&page=101', '&model=articles&tag=', '&model=categories&category=inca', '&model=pages&where=x']) {
    assert.throws(() => parseListingQuery(url + suffix, 'fixture'), { status: 400 })
  }
  assert.throws(() => parseSettingsQuery(url, ''), { status: 503 })
  assert.throws(() => parseSettingsQuery(url, 'other'), { status: 404 })
  assert.throws(() => parseSettingsQuery(url + '&depth=1', 'fixture'), { status: 400 })
})

test('public DTOs reject internal fields and taxonomy routes', () => {
  const term = { schemaVersion: 1, siteId: 'fixture', model: 'tags', page: 1, nextPage: null, truncated: false, items: [{ slug: 'inca', title: 'Inca', parent: null }] }
  assert.ok(isPublicListingV1(term))
  assert.ok(isPublicListingV1({ ...term, page: 100, truncated: true }))
  assert.equal(isPublicListingV1({ ...term, truncated: true }), false)
  assert.equal(isPublicListingV1({ ...term, page: 100, truncated: true, nextPage: 101 }), false)
  term.items[0].pathname = '/inca/'
  assert.equal(isPublicListingV1(term), false)
  const settings = { schemaVersion: 1, siteId: 'fixture', title: 'Fixture', locale: 'en', market: 'global', logo: null, mainNavigation: [], footerNavigation: [] }
  assert.ok(isPublicSettingsV1(settings))
  assert.equal(isPublicSettingsV1({ ...settings, contactEmail: 'private' }), false)
  assert.equal(isPublicSettingsV1({ ...settings, mainNavigation: [{ label: 'Home', pathname: '/', id: 1 }] }), false)
})
