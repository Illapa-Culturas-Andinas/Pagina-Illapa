
import assert from 'node:assert/strict'
import { test } from 'node:test'
import Ajv from 'ajv'
import { specV2 } from '../../../packages/contracts/generate-public-v2.mjs'
import { PublicV2Client, PublicV2ContractError } from '../../../packages/contracts/public-v2.client.ts'
import {
  isPublicRouteV2, isPublicCategoriesV2, isPublicListingV2, isPublicComponentsV2,
} from '../../../packages/contracts/public-navigation-v2.ts'
import { componentTypes } from '../../../packages/contracts/components-v1.ts'
import { parseListingV2Query, parseRouteV2Query, parseComponentsV2Query } from '../src/public/navigation-v2-query.ts'

const spec = JSON.parse(specV2)
const ajv = new Ajv({ strict: false, validateFormats: false })
const siteId = 'illapa-en'
const pathname = '/destinos/'
const seo = { title: 'Destinos', description: 'Viajes', indexIntent: 'noindex' }
const base = { schemaVersion: 2, siteId, pathname, title: 'Destinos', summary: 'Viajes', seo, breadcrumbs: [], components: [] }
const route = { ...base, kind: 'category', listing: { category: pathname } }
const tree = { schemaVersion: 2, siteId, categories: [{ title: 'Destinos', pathname, children: [] }] }
const listing = { schemaVersion: 2, siteId, category: pathname, hasMore: false, nextCursor: null,
  items: [{ title: 'Cusco', pathname: '/destinos/cusco/', summary: 'Test', seo, image: null }] }
const catalog = { schemaVersion: 2, components: componentTypes.map(type => ({ type, versions: [1] })) }

test('new response DTOs agree with OpenAPI and reject extra data', () => {
  for (const [name, guard, dto] of [
    ['PublicRouteV2', isPublicRouteV2, route],
    ['PublicRouteV2', isPublicRouteV2, { ...base, kind: 'page' }],
    ['PublicCategoriesV2', isPublicCategoriesV2, tree],
    ['PublicListingV2', isPublicListingV2, listing],
    ['PublicComponentsV2', isPublicComponentsV2, catalog],
  ]) {
    const schema = ajv.compile({ ...spec, $ref: `#/components/schemas/${name}` })
    assert.equal(schema(dto), true, ajv.errorsText(schema.errors))
    assert.equal(guard(dto), true)
    assert.equal(schema({ ...dto, authorization: {} }), false)
    assert.equal(guard({ ...dto, authorization: {} }), false)
  }
  assert.equal(isPublicRouteV2({ ...route, listing: { category: '/otra/' } }), false)
  assert.equal(isPublicRouteV2({ ...route, components: [{ type: 'heading', level: 2, text: 'x', script: 'x' }] }), false)
  assert.equal(isPublicListingV2({ ...listing, hasMore: true }), false)
  assert.equal(isPublicListingV2({ ...listing, items: [...listing.items, ...listing.items] }), false)
  assert.equal(isPublicListingV2({ ...listing, items: [{ ...listing.items[0], image: { title: '', alt: '',
    urls: { original: '//example.com/', hero: '//example.com/', card: '//example.com/' },
  } }] }), false)
  let node = { title: '5', pathname: '/a/b/c/d/e/', children: [] }
  for (const path of ['/a/b/c/d/', '/a/b/c/', '/a/b/', '/a/']) node = { title: path, pathname: path, children: [node] }
  assert.equal(isPublicCategoriesV2({ ...tree, categories: [node] }), false)
})

test('route and listing params reject traversal, out-of-range and duplicate values', () => {
  const request = query => `https://cms.example.test/?siteId=${siteId}&${query}`
  assert.deepEqual(parseRouteV2Query(request('path=%2FDestinos'), siteId), { siteId, pathname })
  for (const path of ['%2F..%2F', '%2F%252e%252e%2F', '%2F%2Fejemplo', '%2Fadmin%2F']) {
    assert.throws(() => parseRouteV2Query(request('path=' + path), siteId), { status: 400 })
  }
  for (const extra of ['&limit=0', '&limit=26', '&limit=1.5', '&cursor=invalid', '&category=%2Fa%2F', '&other=1']) {
    assert.throws(() => parseListingV2Query(request('category=%2Fdestinos%2F' + extra), siteId), { status: 400 })
  }
  assert.throws(() => parseRouteV2Query(request('path=/'), 'illapa-pt'), { status: 404 })
  assert.throws(() => parseRouteV2Query(request('path=/'), ''), { status: 503 })
  assert.throws(() => parseComponentsV2Query(request('')), { status: 400 })
})

test('page routes and the generated client preserve authorized profile and external image additions', async () => {
  const profile = { key: 'institutional', kind: 'institutional', version: 1, data: {} }
  const image = { source: 'external', url: 'https://images.example.org/photo.jpg', alt: 'Montaña', license: 'CC BY 4.0', credit: 'Autora' }
  const page = { ...base, kind: 'page', profile, components: [{ type: 'image', image, instance: { id: 'image-one', origin: 'local', schemaVersion: 1 } }] }
  const schema = ajv.compile({ ...spec, $ref: '#/components/schemas/PublicRouteV2' })
  assert.equal(schema(page), true, ajv.errorsText(schema.errors))
  assert.equal(isPublicRouteV2(page), true)
  const client = new PublicV2Client('https://cms.example.test', async () => Response.json(page))
  assert.deepEqual(await client.getRoute({ siteId, path: pathname }), page)
  assert.equal(isPublicRouteV2({ ...page, profile: { ...profile, authorization: {} } }), false)
  for (const bad of [{ ...image, credit: '' }, { ...image, url: 'http://images.example.org/' }, { ...image, url: 'https://127.0.0.1/private' }]) {
    assert.equal(isPublicRouteV2({ ...page, components: [{ type: 'image', image: bad }] }), false)
  }
})

test('generated client rejects cross-site responses, wrong listing limits and wrong paths', async () => {
  let body = { ...route, siteId: 'illapa-pt' }
  const client = new PublicV2Client('https://cms.example.test', async () => Response.json(body))
  await assert.rejects(client.getRoute({ siteId, path: pathname }), PublicV2ContractError)
  body = route
  assert.deepEqual(await client.getRoute({ siteId, path: '/DESTINOS' }), route)
  await assert.rejects(client.getRoute({ siteId, path: '/ausente/' }), PublicV2ContractError)
  body = { ...listing, items: [...listing.items, { ...listing.items[0], pathname: '/destinos/otro/' }] }
  await assert.rejects(client.getListing({ siteId, category: pathname, limit: 1 }), PublicV2ContractError)
})
