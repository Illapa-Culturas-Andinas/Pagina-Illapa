import assert from 'node:assert/strict'
import { test } from 'node:test'
import { registerHooks } from 'node:module'
import Ajv from 'ajv'
import { openapi } from '../../../packages/contracts/public-v1.openapi.mjs'
import { publicFixtures } from './public-fixtures.ts'

// The app's TS sources use bundler style extensionless imports. Resolve those for Node tests.
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
    try { return nextResolve(specifier + '.ts', context) } catch { /* Preserve native failure. */ }
  }
  return nextResolve(specifier, context)
} })
const { PublicV1Client, PublicV1ContractError } = await import('../../../packages/contracts/public-v1.client.ts')
const { isPublicContentV1 } = await import('../src/public/contract.ts')
const { isPublicSettingsV1, isPublicTermV1 } = await import('../src/public/catalog-contract.ts')
const { parseImageQuery, parseListingQuery, parseTermQuery, publicImageURL } = await import('../src/public/query.ts')
const { contentMedia, getPublicProjection, pageSections, projectSections } = await import('../src/public/projections.ts')
const { publicImage } = await import('../src/public/media.ts')
const { fingerprint } = await import('../src/editorial/workflow.ts')

const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })
const schema = name => ajv.compile({ ...openapi, $ref: `#/components/schemas/${name}` })
const generation = 'a'.repeat(32)
const variants = ['original', 'card', 'hero']
const imageFor = use => ({ title: 'Image', alt: 'Alt', urls: Object.fromEntries(variants
  .map(variant => [variant, publicImageURL({ siteId: 'ter10-en', pathname: '/page/', ...use, variant, generation })])) })
const link = { collection: 'tours', pathname: '/tours/fixture/', title: 'Fixture' }

// A projection context where media 1 and 2 are available images and 9 is not available.
function context(data) {
  const media = new Map([['1', { kind: 'image', title: 'One', alt: 'Default one' }], ['2', { kind: 'image', title: 'Two', alt: 'Default two' }],
    ['3', { kind: 'document', title: 'PDF', alt: 'Document' }]])
  const images = new Map()
  return { images, rich: () => ({ type: 'root', children: [] }), resolve: target => target === 'known' ? link : null,
    media, parentLink: null, children: { links: [], truncated: false }, sections: pageSections(data),
    image: (use, mediaId, alt) => publicImage({ images, siteId: 'ter10-en', target: { pathname: '/page/', ...use }, generation, media, mediaId, alt }) }
}

test('home and commercial blocks project closed DTOs and omit unavailable destinations', () => {
  const data = { pageKind: 'home', sections: [
    { blockType: 'cta', heading: 'Hidden', label: 'Go', target: 'withdrawn' },
    { blockType: 'hero', heading: 'Hero', text: '', image: 1, internalNote: 'private' },
    { blockType: 'cta', heading: 'Visible', text: 'Support', label: 'Go', target: 'known' },
    { blockType: 'gallery', heading: 'Gallery', items: [{ image: 1, caption: 'First' }, { image: 2, caption: null }] },
  ] }
  const projected = context(data)
  const sections = projectSections(projected)
  assert.deepEqual(sections.map(section => section.type), ['hero', 'cta', 'gallery'])
  assert.deepEqual(sections[0], { type: 'hero', heading: 'Hero', image: { ...imageFor({ section: 1 }), title: 'One', alt: 'Default one' } })
  assert.deepEqual(sections[1], { type: 'cta', heading: 'Visible', text: 'Support', label: 'Go', target: link })
  assert.deepEqual(sections[2].items.map(item => item.caption), ['First', undefined])
  // Native block positions identify images even when an earlier block is omitted.
  assert.equal(projected.images.get(imageFor({ section: 1 }).urls.card), '1')
  assert.equal(projected.images.get(imageFor({ section: 3, item: 1 }).urls.hero), '2')
  const page = { ...publicFixtures[4], details: { pageKind: 'home', sections } }
  assert.equal(isPublicContentV1(page), true)
  const wire = schema('PublicContentV1')
  assert.equal(wire(page), true, ajv.errorsText(wire.errors))
  for (const changed of [{ ...sections[1], verificationEvidence: 'x' }, { ...sections[0], image: { title: 'x', alt: 'y' } },
    { ...sections[2], items: Array.from({ length: 25 }, () => sections[2].items[0]) }]) {
    const unsafe = { ...page, details: { pageKind: 'home', sections: [changed] } }
    assert.equal(isPublicContentV1(unsafe), false)
    assert.equal(wire(unsafe), false)
  }
  for (const image of [9, 3, null]) {
    assert.throws(() => projectSections(context({ sections: [{ blockType: 'hero', heading: 'Hero', image }] })), { status: 404 })
  }
})

test('editorial media exposes hero, social and ordered gallery with per-use alt, never documents', () => {
  const data = { mediaReferences: [
    { asset: 3, usage: 'document', rightsEvidence: 'private' }, { asset: 2, usage: 'gallery', alt: 'Specific', assetReference: 'private' },
    { asset: 1, usage: 'hero', alt: '  ' }, { asset: 1, usage: 'gallery' },
  ] }
  const media = contentMedia(data, context({}))
  assert.deepEqual([media.hero.alt, media.social, media.gallery.map(image => image.alt)], ['Default one', null, ['Specific', 'Default one']])
  assert.match(media.gallery[1].urls.card, /slot=gallery&item=1&variant=card/)
  assert.ok(!JSON.stringify(media).includes('private'))
})

test('tour calls to action expose only a verified label', () => {
  const tours = getPublicProjection('tours')
  const project = cta => tours.project({ durationDays: 3, cta }, { rich: value => value }).cta
  assert.deepEqual(project({ label: 'Ask', commercialReference: 'internal-1', verificationEvidence: 'ops' }), { label: 'Ask' })
  for (const cta of [null, {}, { label: 'Ask' }, { label: 'Ask', verificationEvidence: ' ' }, { verificationEvidence: 'ops' }]) {
    assert.equal(project(cta), undefined)
  }
})

test('image queries accept exactly one canonical target and round-trip', () => {
  const url = query => 'https://cms.example' + query
  const common = { siteId: 'ter10-en', variant: 'card', generation }
  const targets = [{ pathname: '/page/', section: 0 }, { pathname: '/page/', section: 99, item: 23 }, { pathname: '/page/', slot: 'hero' },
    { pathname: '/page/', slot: 'social' }, { pathname: '/page/', slot: 'gallery', item: 99 }, { brand: 'logo' }, { model: 'tags', term: 'inca' }]
  for (const target of targets) {
    const query = { ...target, ...common }
    assert.deepEqual(parseImageQuery(url(publicImageURL(query)), 'ter10-en'), query)
  }
  const base = publicImageURL({ pathname: '/page/', section: 0, ...common })
  for (const bad of [base + '&slot=hero', base + '&brand=logo', base + '&item=24', base + '&model=tags',
    publicImageURL({ pathname: '/page/', slot: 'hero', ...common }) + '&item=0',
    publicImageURL({ pathname: '/page/', slot: 'gallery', ...common }),
    publicImageURL({ brand: 'logo', ...common }) + '&pathname=%2F', publicImageURL({ brand: 'unknown', ...common }),
    publicImageURL({ model: 'tours', term: 'inca', ...common }), publicImageURL({ model: 'tags', ...common }),
    publicImageURL({ pathname: '/page/', ...common })]) {
    assert.throws(() => parseImageQuery(url(bad), 'ter10-en'), { status: 400 }, bad)
  }
})

test('generated client mirrors target exclusivity before sending a request', async () => {
  let requests = 0
  const api = new PublicV1Client('https://cms.example', async () => { requests++; return new Response(null, { headers: { 'content-type': 'image/webp' } }) })
  const common = { siteId: 'ter10-en', variant: 'card', generation }
  for (const target of [{ pathname: '/page/', slot: 'hero' }, { brand: 'logo' }, { model: 'categories', term: 'inca' }, { pathname: '/page/', section: 2, item: 1 }]) {
    await api.headImage({ ...common, ...target })
  }
  assert.equal(requests, 4)
  for (const target of [{}, { pathname: '/page/' }, { pathname: '/page/', section: 0, slot: 'hero' }, { pathname: '/page/', slot: 'gallery' },
    { brand: 'logo', pathname: '/page/' }, { brand: 'favicon' }, { model: 'tags' }, { pathname: '/page/', section: 0, item: 24 }]) {
    await assert.rejects(api.headImage({ ...common, ...target }), PublicV1ContractError)
  }
  await assert.rejects(api.getListing({ siteId: 'ter10-en', model: 'tags', related: '/page/' }), PublicV1ContractError)
  await assert.rejects(api.getTerm({ siteId: 'ter10-en', model: 'tours', slug: 'inca' }), PublicV1ContractError)
  assert.equal(requests, 4)
})

test('term hubs, hub filters and settings stay closed', async () => {
  const term = { schemaVersion: 1, siteId: 'ter10-en', model: 'categories', slug: 'inca', title: 'Inca', indexIntent: 'noindex',
    image: null, ancestors: [{ slug: 'peru', title: 'Peru' }], children: [], childrenTruncated: false }
  const wire = schema('PublicTermV1')
  assert.equal(isPublicTermV1(term), true)
  assert.equal(wire(term), true, ajv.errorsText(wire.errors))
  for (const changed of [{ pathname: '/inca/' }, { indexIntent: 'unspecified' }, { ancestors: [{ slug: 'Peru', title: 'x' }] }, { image: 7 }]) {
    assert.equal(isPublicTermV1({ ...term, ...changed }), false)
    assert.equal(wire({ ...term, ...changed }), false)
  }
  const api = new PublicV1Client('https://cms.example', async () => Response.json(term))
  assert.equal((await api.getTerm({ siteId: 'ter10-en', model: 'categories', slug: 'inca' })).slug, 'inca')
  await assert.rejects(api.getTerm({ siteId: 'ter10-en', model: 'categories', slug: 'other' }), PublicV1ContractError)
  assert.deepEqual(parseTermQuery('https://cms.example/?siteId=ter10-en&model=tags&slug=inca', 'ter10-en'), { siteId: 'ter10-en', model: 'tags', slug: 'inca' })
  for (const query of ['model=tours&slug=inca', 'model=tags', 'model=tags&slug=Bad', 'model=tags&slug=inca&depth=1']) {
    assert.throws(() => parseTermQuery('https://cms.example/?siteId=ter10-en&' + query, 'ter10-en'), { status: 400 })
  }
  const list = 'https://cms.example/?siteId=ter10-en&model=tours&related=%2FDestinations%2Fcusco'
  assert.equal(parseListingQuery(list, 'ter10-en').related, '/destinations/cusco/')
  assert.throws(() => parseListingQuery(list.replace('model=tours', 'model=tags'), 'ter10-en'), { status: 400 })
  const settings = { schemaVersion: 1, siteId: 'ter10-en', title: 'Illapa', locale: 'en', market: 'global', logo: null,
    mainNavigation: [{ label: 'Tours', pathname: '/tours/', children: [{ label: 'One', pathname: '/tours/one/' }] }], footerNavigation: [] }
  const site = schema('PublicSettingsV1')
  assert.equal(isPublicSettingsV1(settings), true)
  assert.equal(site(settings), true, ajv.errorsText(site.errors))
  const nested = structuredClone(settings)
  nested.mainNavigation[0].children[0].children = []
  assert.equal(isPublicSettingsV1(nested), false)
  assert.equal(site(nested), false)
})

test('evidence approved before branding and submenus keeps its digest', () => {
  const settingsFields = ['title', 'tagline', 'logo', 'mainNavigation', 'footerNavigation']
  const before = { title: 'Brand', tagline: null, mainNavigation: [{ id: 'a', label: 'Home', target: { relationTo: 'pages', value: 1 } }], footerNavigation: [] }
  const old = fingerprint(before, ['title', 'tagline', 'mainNavigation', 'footerNavigation'], 1)
  const upgraded = { ...before, logo: null, mainNavigation: [{ ...before.mainNavigation[0], subItems: [] }] }
  assert.equal(fingerprint(upgraded, settingsFields, 1, 'site-settings'), old)
  assert.notEqual(fingerprint({ ...upgraded, logo: 4 }, settingsFields, 1, 'site-settings'), old)
  assert.notEqual(fingerprint({ ...upgraded, mainNavigation: [{ ...before.mainNavigation[0], subItems: [{ id: 'b', label: 'Sub' }] }] }, settingsFields, 1, 'site-settings'), old)
  // The omission belongs to settings only: other collections keep every value.
  assert.notEqual(fingerprint({ title: 'x', logo: null }, ['title', 'logo'], 1), fingerprint({ title: 'x' }, ['title'], 1))
})
