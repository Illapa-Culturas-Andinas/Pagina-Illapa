import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parsePublicQuery, parseImageQuery, PublicReadError } from '../src/public/query.ts'
import { getPublicProjection, pageSections } from '../src/public/projections.ts'
import { isPublicContentV1 } from '../src/public/contract.ts'
import { publicFixtures } from './public-fixtures.ts'
import { imageGeneration } from '../src/public/image-generation.ts'

const url = (query) => `http://untrusted.example/public/v1/content?${query}`
test('public v1 uses explicit site allowlist and normalizes routes', () => {
  assert.deepEqual(parsePublicQuery(url('siteId=ter10-en&pathname=%2FTOURS%2Ffixture'), 'ter10-en,other-en'), { siteId: 'ter10-en', pathname: '/tours/fixture/' })
  assert.throws(() => parsePublicQuery(url('siteId=ter10-en&pathname=%2F'), ''), error => error instanceof PublicReadError && error.status === 503)
  assert.throws(() => parsePublicQuery(url('siteId=other-en&pathname=%2F'), 'ter10-en'), error => error instanceof PublicReadError && error.status === 404)
})
test('public v1 rejects ambiguous or malformed query and does not use Host', () => {
  for (const query of ['siteId=ter10-en&siteId=other-en&pathname=%2F', 'siteId=ter10-en&pathname=%2F&token=secret', 'siteId=ter10-en&pathname=%2F%2561dmin', 'siteId=ter10-en&pathname=https%3A%2F%2Fevil.test']) {
    assert.throws(() => parsePublicQuery(url(query), 'ter10-en'), error => error instanceof PublicReadError && error.status === 400)
  }
})

test('public image URLs require an authorized site, closed use and image variant', () => {
  const generation = imageGeneration('ter10-en', '/page/', 'version-1', 'approved-hash-1')
  const path = `siteId=ter10-en&pathname=%2Fpage%2F&section=0&variant=card&generation=${generation}`
  assert.deepEqual(parseImageQuery(url(path), 'ter10-en'), {
    siteId: 'ter10-en', pathname: '/page/', section: 0, variant: 'card', generation,
  })
  assert.notEqual(generation, imageGeneration('ter10-en', '/page/', 'version-2', 'approved-hash-2'))
  for (const query of [path + '&section=1', path + '&token=1', path.replace('variant=card', 'variant=document'),
    path.replace('section=0', 'section=100'), path.replace('siteId=ter10-en', 'siteId=other-site'),
    path.replace(`&generation=${generation}`, ''), path.replace(generation, 'not-a-generation')]) {
    assert.throws(() => parseImageQuery(url(query), 'ter10-en'), error => error instanceof PublicReadError)
  }
})

test('closed public contract accepts every discriminated model and rejects leaks and invalid options', () => {
  for (const fixture of publicFixtures) assert.equal(isPublicContentV1(fixture), true, fixture.collection)
  const article = structuredClone(publicFixtures.find(item => item.collection === 'articles'))
  article.details.reviewedAt = null
  assert.equal(isPublicContentV1(article), false)
  delete article.details.reviewedAt
  article.details.sources.push({ label: 'source', url: 'https://example.test', consultedAt: '2026-11-23', internalId: 42 })
  assert.equal(isPublicContentV1(article), false)
  const tour = structuredClone(publicFixtures.find(item => item.collection === 'tours'))
  tour.details.difficulty = 'invalid'
  assert.equal(isPublicContentV1(tour), false)
  const page = structuredClone(publicFixtures.find(item => item.collection === 'pages'))
  const urls = Object.fromEntries(['original', 'card', 'hero'].map(variant => [variant, '/public/v1/image?variant=' + variant]))
  page.details.sections.push({ type: 'governed-image', heading: 'Approved image', image: { title: 'Fixture', alt: 'Green rectangle', urls } })
  assert.equal(isPublicContentV1(page), true)
  page.details.sections.at(-1).image.url = '/assets/private'
  assert.equal(isPublicContentV1(page), false)
  page.details.sections.pop()
  page.details.sections.push({ type: 'script', heading: 'unsafe', code: 'alert(1)' })
  assert.equal(isPublicContentV1(page), false)
  const leaked = { ...publicFixtures[0], mediaReferences: [{ assetReference: 'private' }] }
  assert.equal(isPublicContentV1(leaked), false)
  const malformed = { ...publicFixtures[0], title: undefined }
  assert.equal(isPublicContentV1(malformed), false)
})

test('server projections require explicit registration for models and Page blocks', () => {
  for (const fixture of publicFixtures) assert.equal(getPublicProjection(fixture.collection)?.collection, fixture.collection)
  for (const name of ['travel-resources', 'constructor', '__proto__']) assert.equal(getPublicProjection(name), undefined)
  for (const blockType of ['unknown', 'constructor', '__proto__']) {
    assert.throws(() => pageSections({ sections: [{ blockType }] }), error => error instanceof PublicReadError && error.status === 503)
  }
})
