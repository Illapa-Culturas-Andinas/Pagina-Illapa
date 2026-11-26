import assert from 'node:assert/strict'
import Ajv from 'ajv'
import type { Payload, TypedUser } from 'payload'
import openapi from '../../../packages/contracts/public-v1.openapi.json'
import { PublicV1Client } from '../../../packages/contracts/public-v1.client.ts'
import { isPublicContentV1, type PublicContentV1, type PublicImage } from '../../../packages/contracts/public-content-v1.ts'
import { isPublicTermV1 } from '../../../packages/contracts/public-catalog-v1.ts'
import type { ContentType, EditorialType } from '../src/collections/content/fields'
import { publishImage } from './publish-image'

type Doc = { id: string; version: string; state: string }

/** TER-13 media, hubs, commercial blocks and taxonomy data over real HTTP and PostgreSQL. */
export async function verifyPublicContract({ payload, base, token, actors, create, publish }: {
  payload: Payload; base: string; token: string
  actors: { editor: TypedUser; reviewer: TypedUser; publisher: TypedUser }
  create: (type: EditorialType, content: object) => Promise<Doc>
  publish: (type: EditorialType, doc: Doc) => Promise<unknown>
}) {
  const siteId = 'ter10-en'
  const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })
  const validator = (name: string) => ajv.compile({ ...openapi, $ref: `#/components/schemas/${name}` })
  const wireContent = validator('PublicContentV1'), wireTerm = validator('PublicTermV1'), wireListing = validator('PublicListingV1')
  const client = new PublicV1Client(base)
  const get = async (path: string, status = 200) => {
    const response = await fetch(base + path)
    assert.equal(response.status, status, path)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    return response.json()
  }
  const content = async (pathname: string) => {
    const dto = await get('/public/v1/content?' + new URLSearchParams({ siteId, pathname })) as PublicContentV1
    assert.equal(isPublicContentV1(dto), true, pathname)
    assert.equal(wireContent(dto), true, ajv.errorsText(wireContent.errors))
    return dto
  }
  const listed = async (query: Record<string, string>) => {
    const dto = await get('/public/v1/listing?' + new URLSearchParams({ siteId, ...query }))
    assert.equal(wireListing(dto), true, ajv.errorsText(wireListing.errors))
    return dto.items as { pathname?: string; slug?: string; parent?: string | null }[]
  }
  const image = async (url: string, status = 200) => {
    for (const method of ['GET', 'HEAD']) {
      const response = await fetch(base + url, { method })
      assert.equal(response.status, status, method + ' ' + url)
      if (status === 200) assert.equal(response.headers.get('content-type'), 'image/webp')
      const length = (await response.arrayBuffer()).byteLength
      assert.equal(length > 0, status === 200 && method === 'GET', method + ' ' + url)
    }
  }
  const offered = async (images: PublicImage[]) => { for (const item of images) await image(item.urls.card) }
  const rich = { root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1,
    direction: null, format: '', indent: 0, children: [{ type: 'text', version: 1, text: 'Contract fixture', format: 0, detail: 0, mode: 'normal', style: '' }] }] } }
  const route = (type: ContentType, pathname: string, extra: object) => ({ title: 'Contract ' + pathname, summary: 'Not an approved commercial offer',
    body: rich, pathname, seo: { title: 'Fixture', description: 'Fixture', indexIntent: 'noindex' },
    ...(type === 'tours' ? { productIdentity: pathname, durationDays: 2, itinerary: [{ stage: 1, title: 'Fixture', description: rich }] } : {}),
    ...(type === 'destinations' ? { geographicDescription: 'Contract fixture' } : {}),
    ...(type === 'pages' ? { pageKind: 'commercial-hub', sections: [{ blockType: 'prose', heading: 'Fixture', body: rich }] } : {}), ...extra })
  const live = async (type: ContentType, pathname: string, extra: object = {}) => {
    const doc = await create(type, route(type, pathname, extra))
    await publish(type, doc)
    return doc
  }
  const first = await publishImage({ payload, base, token, actors, siteId, title: 'Contract first', color: { r: 200, g: 20, b: 20 } })
  const second = await publishImage({ payload, base, token, actors, siteId, title: 'Contract second', color: { r: 20, g: 20, b: 200 } })

  // Destination hierarchy: only published direct children appear.
  const region = await live('destinations', '/contract-region/')
  const city = await live('destinations', '/contract-region/city/', { parent: Number(region.id) })
  await live('destinations', '/contract-region/city/district/', { parent: Number(city.id) })
  await create('destinations', route('destinations', '/contract-region/draft/', { parent: Number(region.id) }))
  const hub = await content('/contract-region/')
  if (hub.collection !== 'destinations') throw new Error('Expected destination')
  assert.deepEqual(hub.details.children.map(link => link.pathname), ['/contract-region/city/'])
  assert.equal(hub.details.childrenTruncated, false)
  assert.deepEqual(hub.media, { hero: null, social: null, gallery: [] })

  // Tour media and call to action.
  await assert.rejects(() => create('tours', route('tours', '/contract-two-heroes/', { mediaReferences: [
    { asset: first.id, usage: 'hero' }, { asset: second.id, usage: 'hero' } ] })), /un solo uso hero/)
  await assert.rejects(() => create('tours', route('tours', '/contract-bad-cta/', { cta: { label: 'Ask' } }))
    .then(doc => publish('tours', doc)), /cta\./)
  const tour = await live('tours', '/contract-tour/', { destinations: [Number(city.id)],
    cta: { label: 'Request information', commercialReference: 'internal-reference-fixture', verificationEvidence: 'private-evidence-fixture' },
    mediaReferences: [{ asset: first.id, usage: 'hero', alt: 'Hero specific alt' }, { asset: second.id, usage: 'gallery' },
      { asset: first.id, usage: 'gallery' }, { asset: second.id, usage: 'social' }] })
  const product = await content('/contract-tour/')
  if (product.collection !== 'tours') throw new Error('Expected tour')
  assert.deepEqual(product.details.cta, { label: 'Request information' })
  assert.ok(!/internal-reference-fixture|private-evidence-fixture|rightsEvidence|assetReference/.test(JSON.stringify(product)))
  assert.equal(product.media.hero?.alt, 'Hero specific alt')
  assert.deepEqual(product.media.gallery.map(item => item.title), ['Contract second', 'Contract first'])
  assert.equal(product.media.social?.title, 'Contract second')
  await offered([product.media.hero!, product.media.social!, ...product.media.gallery])
  const hero = product.media.hero!.urls.card
  await image(hero.replace('slot=hero', 'slot=gallery&item=2'), 404)
  await image(hero.replace(/generation=[a-f0-9]{32}/, 'generation=' + '0'.repeat(32)), 404)
  await image(hero.replace('siteId=ter10-en', 'siteId=ter10-other'), 404)
  const heroQuery = Object.fromEntries(new URL(hero, base).searchParams)
  assert.ok((await client.getImage({ siteId, pathname: heroQuery.pathname, slot: 'hero', variant: 'card', generation: heroQuery.generation })).byteLength > 0)

  // Hubs by relationship.
  assert.deepEqual((await listed({ model: 'tours', related: '/contract-region/city/' })).map(item => item.pathname), ['/contract-tour/'])
  assert.deepEqual((await listed({ model: 'destinations', related: '/contract-region/' })).map(item => item.pathname), ['/contract-region/city/'])
  assert.deepEqual(await listed({ model: 'tours', related: '/contract-region/' }), [])
  assert.deepEqual(await listed({ model: 'tours', related: '/contract-absent/' }), [])

  // Home and commercial blocks.
  const unpublished = await create('pages', route('pages', '/contract-unpublished/', {}))
  await assert.rejects(() => create('pages', route('pages', '/contract-dead-cta/', { sections: [
    { blockType: 'cta', heading: 'Dead', label: 'Go', target: { relationTo: 'pages', value: Number(unpublished.id) } },
  ] })).then(doc => publish('pages', doc)))
  const toTour = { relationTo: 'tours', value: Number(tour.id) }, toRegion = { relationTo: 'destinations', value: Number(region.id) }
  await live('pages', '/contract-landing/', { sections: [
    { blockType: 'hero', heading: 'Landing', text: 'Fixture text', image: first.id },
    { blockType: 'cta', heading: 'Tour', label: 'View', target: toTour },
    { blockType: 'cta', heading: 'Region', label: 'Explore', target: toRegion },
    { blockType: 'gallery', heading: 'Gallery', items: [{ image: second.id, caption: 'Second' }, { image: first.id }] },
  ] })
  const landing = await content('/contract-landing/')
  if (landing.collection !== 'pages') throw new Error('Expected page')
  const [cover, tourLink, regionLink, gallery] = landing.details.sections
  assert.ok(cover.type === 'hero' && tourLink.type === 'cta' && regionLink.type === 'cta' && gallery.type === 'gallery')
  assert.equal(tourLink.target.pathname, '/contract-tour/')
  assert.equal(regionLink.target.pathname, '/contract-region/')
  assert.deepEqual(gallery.items.map(item => item.caption), ['Second', undefined])
  await offered([cover.image, ...gallery.items.map(item => item.image)])
  await image(cover.image.urls.card.replace('section=0', 'section=1'), 404)
  await image(gallery.items[0].image.urls.card.replace('item=0', 'item=2'), 404)
  await image(gallery.items[0].image.urls.card.replace('&item=0', ''), 404)
  await live('pages', '/contract-links/', { sections: [
    { blockType: 'cta', heading: 'Tour', label: 'View', target: toTour },
    { blockType: 'cta', heading: 'Region', label: 'Explore', target: toRegion },
  ] })

  // Taxonomy hubs.
  const root = await create('categories', { title: 'Contract root', description: 'Fixture hub', image: first.id })
  await publish('categories', root)
  const leaf = await create('categories', { title: 'Contract leaf', parent: Number(root.id) })
  await publish('categories', leaf)
  await create('categories', { title: 'Contract hidden', parent: Number(root.id) })
  const term = async (slug: string) => {
    const dto = await get('/public/v1/term?' + new URLSearchParams({ siteId, model: 'categories', slug }))
    assert.equal(isPublicTermV1(dto), true)
    assert.equal(wireTerm(dto), true, ajv.errorsText(wireTerm.errors))
    return dto
  }
  const category = await term('contract-root')
  assert.deepEqual(category.children, [{ slug: 'contract-leaf', title: 'Contract leaf' }])
  assert.equal(category.indexIntent, 'noindex')
  assert.equal('pathname' in category, false)
  await offered([category.image])
  assert.deepEqual((await term('contract-leaf')).ancestors, [{ slug: 'contract-root', title: 'Contract root' }])
  assert.deepEqual((await client.getTerm({ siteId, model: 'categories', slug: 'contract-root' })), category)
  await get('/public/v1/term?' + new URLSearchParams({ siteId, model: 'categories', slug: 'contract-hidden' }), 404)
  await get('/public/v1/term?' + new URLSearchParams({ siteId: 'ter10-other', model: 'categories', slug: 'contract-root' }), 404)
  await get('/public/v1/term?' + new URLSearchParams({ siteId, model: 'pages', slug: 'contract-root' }), 400)
  const terms: { slug?: string; parent?: string | null }[] = []
  for (let page = 1; page < 5 && !terms.some(item => item.slug === 'contract-leaf'); page++) {
    terms.push(...await listed({ model: 'categories', limit: '25', page: String(page) }))
  }
  assert.equal(terms.find(item => item.slug === 'contract-leaf')?.parent, 'contract-root')
  assert.equal(terms.find(item => item.slug === 'contract-root')?.parent, null)

  // Withdrawal removes every use at once.
  await first.withdraw()
  for (const url of [hero, cover.image.urls.card, gallery.items[0].image.urls.card, category.image.urls.card]) await image(url, 404)
  for (const pathname of ['/contract-tour/', '/contract-landing/']) await get('/public/v1/content?' + new URLSearchParams({ siteId, pathname }), 404)
  assert.deepEqual(await listed({ model: 'tours', related: '/contract-region/city/' }), [])
  const remaining = await content('/contract-links/')
  if (remaining.collection !== 'pages') throw new Error('Expected page')
  assert.deepEqual(remaining.details.sections.map(section => section.type === 'cta' && section.target.pathname), ['/contract-region/'])
  assert.equal((await term('contract-root')).image, null)
  console.log('TER-13 contract: governed content media, CTA, destination and category hubs, commercial blocks and withdrawal passed')
}
