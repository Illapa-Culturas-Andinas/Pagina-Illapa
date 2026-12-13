import assert from 'node:assert/strict'
import test from 'node:test'
import { legacyView, LegacyMappingError, pageFromLegacy, remapLexical } from '../src/migration/legacy/map.ts'
import { builtinProfiles } from '../src/profiles/model.ts'
import { parseProfileData } from '../src/profiles/validate.ts'

const text = value => ({ type: 'text', version: 1, text: value, format: 0, detail: 0, mode: 'normal', style: '' })
const link = (relationTo, value) => ({ type: 'link', version: 3, id: 'l1', direction: null, format: '', indent: 0, fields: { linkType: 'internal', newTab: false, doc: { relationTo, value } }, children: [text('ver')] })
const doc = (...children) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children }] } })
// Former identities: tours 1, destinations 2 and 3, articles 4 -> pages 101, 102, 103, 104.
const pages = new Map([['tours:1', 101], ['destinations:2', 102], ['destinations:3', 103], ['articles:4', 104]])
const pageOf = (collection, id) => pages.get(`${collection}:${id}`) ?? null
const formers = new Map([...pages].map(([key, value]) => [String(value), { collection: key.split(':')[0], id: key.split(':')[1] }]))
const legacyOf = id => formers.get(id) ?? null

const tour = {
  id: 1, site: 5, title: 'Camino Inca', summary: 'Resumen', body: doc(text('Ver '), link('destinations', 2)), pathname: '/tours/camino-inca/',
  routeChange: { reason: null, decision: null, note: null }, seo: { title: 'Camino', description: 'SEO', indexIntent: 'index', openGraphTitle: null },
  mediaReferences: [{ id: 'm1', asset: 9, assetReference: null, rightsEvidence: 'Licencia', alt: 'Montaña', usage: 'hero' }],
  contextualLinks: [{ id: 'c1', label: 'Artículo', target: { relationTo: 'articles', value: 4 } }],
  highlights: [{ id: 'h1', target: { relationTo: 'pages', value: 50 }, caption: 'Portada' }],
  categories: [7], tags: [8], destinations: [3, 2], experiences: [], articles: [4], pages: [50],
  productIdentity: 'INCA', durationDays: 4, difficulty: null,
  itinerary: [{ id: 'i1', stage: 1, title: 'Día 1', description: doc(link('tours', 1)) }],
  inclusions: [{ id: 'x', item: 'Guía' }], exclusions: [], faq: [], cta: { label: null, commercialReference: null, verificationEvidence: null },
}

test('a legacy tour becomes a tour page whose references point to the replacing pages', () => {
  const page = pageFromLegacy('tours', tour, pageOf)
  assert.equal(page.pageKind, 'tour')
  assert.equal(page.profileVersion, 1)
  assert.deepEqual(page.relatedPages, [103, 102, 104, 50], 'collection order, then the order inside each relation')
  assert.deepEqual(page.body.root.children[0].children[1].fields.doc, { relationTo: 'pages', value: 102 })
  assert.deepEqual(page.contextualLinks, [{ label: 'Artículo', target: { relationTo: 'pages', value: 104 } }])
  assert.deepEqual(page.highlights, [{ target: { relationTo: 'pages', value: 50 }, caption: 'Portada' }])
  assert.deepEqual(page.mediaReferences, [{ asset: 9, assetReference: null, rightsEvidence: 'Licencia', alt: 'Montaña', usage: 'hero' }])
  assert.deepEqual(page.profileData, { productIdentity: 'INCA', durationDays: 4, itinerary: [{ stage: 1, title: 'Día 1', description: doc(link('pages', 101)) }],
    inclusions: [{ item: 'Guía' }], cta: {} })
  assert.equal(page.pathname, '/tours/camino-inca/', 'the reviewed pathname is kept')
  assert.equal(page.slug, null)
  assert.equal(page.primaryCategory, null)
  assert.equal(tour.body.root.children[0].children[1].fields.doc.relationTo, 'destinations', 'the legacy snapshot is never modified')
  // The profile validator accepts what the migration writes, complete.
  assert.ok(parseProfileData(builtinProfiles.tour, page.profileData, true).data)
})

test('the compatibility view restores the legacy shape read by the v1 projection', () => {
  const view = legacyView('tours', pageFromLegacy('tours', tour, pageOf), legacyOf)
  for (const key of ['title', 'summary', 'pathname', 'seo', 'categories', 'tags', 'productIdentity', 'durationDays', 'inclusions']) {
    assert.deepEqual(key === 'inclusions' ? view[key].map(row => row.item) : view[key], key === 'inclusions' ? tour[key].map(row => row.item) : tour[key], key)
  }
  assert.deepEqual(view.destinations, [3, 2])
  assert.deepEqual(view.articles, [4])
  assert.deepEqual(view.experiences, [])
  assert.deepEqual(view.pages, [50])
  assert.deepEqual(view.exclusions, [])
  assert.equal(view.difficulty, null)
  assert.deepEqual(view.itinerary.map(row => [row.stage, row.title]), [[1, 'Día 1']])
})

test('destinations keep their parent as a page; articles keep sources and dates', () => {
  const destination = pageFromLegacy('destinations', { title: 'Cusco', parent: 3, geographicDescription: 'Andes', destinations: [], tours: [1] }, pageOf)
  assert.deepEqual(destination.profileData, { geographicDescription: 'Andes', parent: 103 })
  assert.deepEqual(destination.relatedPages, [101])
  assert.equal(legacyView('destinations', destination, legacyOf).parent, 103, 'the parent stays the native page identity')
  const article = pageFromLegacy('articles', { title: 'Guía', primaryTopic: 'Cusco', searchIntent: 'i', authorName: 'A', editorialKind: 'guide',
    sources: [{ id: 's', label: 'Fuente', url: 'https://example.org/', consultedAt: '2026-01-02T00:00:00.000Z' }], reviewedAt: null, contentUpdatedAt: '2026-02-01T00:00:00.000Z' }, pageOf)
  assert.deepEqual(article.profileData.sources, [{ label: 'Fuente', url: 'https://example.org/', consultedAt: '2026-01-02T00:00:00.000Z' }])
  assert.equal(article.profileData.reviewedAt, undefined)
  assert.ok(parseProfileData(builtinProfiles.article, article.profileData, true).data)
})

test('a reference to a former document without a replacing page stops the mapping', () => {
  assert.throws(() => pageFromLegacy('tours', { ...tour, destinations: [99] }, pageOf), LegacyMappingError)
  assert.throws(() => remapLexical(doc(link('experiences', 77)), pageOf), LegacyMappingError)
})
