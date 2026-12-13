import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import Ajv from 'ajv'
import { spec, client } from '../../../packages/contracts/generate-public-v1.mjs'
import { clientV2, specV2 } from '../../../packages/contracts/generate-public-v2.mjs'
import { openapi } from '../../../packages/contracts/public-v1.openapi.mjs'
import { publicFixtures } from './public-fixtures.ts'
import { isPublicContentV1 } from '../src/public/contract.ts'
import { isPublicListingV1, isPublicSettingsV1 } from '../src/public/catalog-contract.ts'
import { parsePublicQuery, parseListingQuery, parseSettingsQuery, parseImageQuery, parseSettingsImageQuery, PublicReadError } from '../src/public/query.ts'
import { normalizePathname } from '../src/routing/pathname.ts'
import { normalizePublicPathname } from '../../../packages/contracts/public-pathname-v1.ts'
import { declarativeFieldsLimit, declarativeIntegerBound, isPublicRecordV1 } from '../../../packages/contracts/public-declarative-v1.ts'
import { pageSectionsLimit } from '../../../packages/contracts/public-content-v1.ts'
import { isPublicErrorV1 } from '../../../packages/contracts/public-errors-v1.ts'
import { limits, parseValues } from '../src/declarative/schema.ts'

// The app's TS sources use bundler style extensionless imports. Resolve those for Node tests.
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
    try { return nextResolve(specifier + '.ts', context) } catch { /* Preserve native failure. */ }
  }
  return nextResolve(specifier, context)
} })
const { publicResponse } = await import('../src/public/http.ts')
const { projectSettingsV2 } = await import('../src/public/settings.ts')
const { fingerprint } = await import('../src/editorial/fingerprint.ts')
const { pageSections } = await import('../src/public/projections.ts')
const { PublicV1Client, PublicV1HttpError, PublicV1ContractError, PublicV1NetworkError, PublicV1TimeoutError } = await import('../../../packages/contracts/public-v1.client.ts')
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })
const validate = name => ajv.compile({ ...openapi, $ref: `#/components/schemas/${name}` })
const content = validate('PublicContentV1')
const listing = validate('PublicListingV1')
const settings = validate('PublicSettingsV1')

test('committed JSON and TypeScript client reproduce from the source spec', async () => {
  // Git may check files out as CRLF on Windows; compare the generated content as text.
  const normalized = value => value.replace(/\r\n/g, '\n')
  assert.equal(normalized(await readFile(new URL('../../../packages/contracts/public-v1.openapi.json', import.meta.url), 'utf8')), spec)
  assert.equal(normalized(await readFile(new URL('../../../packages/contracts/public-v1.client.ts', import.meta.url), 'utf8')), client)
  assert.equal(normalized(await readFile(new URL('../../../packages/contracts/public-v2.openapi.json', import.meta.url), 'utf8')), specV2)
  assert.equal(normalized(await readFile(new URL('../../../packages/contracts/public-v2.client.ts', import.meta.url), 'utf8')), clientV2)
  assert.equal(openapi.openapi, '3.1.0')
  assert.deepEqual(Object.keys(openapi.paths), ['/public/v1/content', '/public/v1/listing', '/public/v1/settings', '/public/v1/term', '/public/v1/image', '/public/v1/records', '/public/v1/record'])
  assert.deepEqual(Object.keys(openapi.paths['/public/v1/image']), ['get', 'head'])
})

test('every typed content fixture and catalog shape satisfies the wire schema', () => {
  for (const fixture of publicFixtures) {
    assert.equal(isPublicContentV1(fixture), true)
    assert.equal(content(fixture), true, `${fixture.collection}: ${ajv.errorsText(content.errors)}`)
  }
  const term = { schemaVersion: 1, siteId: 'ter10-en', model: 'tags', page: 100, nextPage: null, truncated: true, items: [{ title: 'Inca', slug: 'inca', parent: null }] }
  const route = { schemaVersion: 1, siteId: 'ter10-en', model: 'tours', page: 1, nextPage: 2, truncated: false, items: [{ title: 'Tour', pathname: '/tours/fixture/', summary: 'Summary' }] }
  for (const item of [term, route]) { assert.equal(isPublicListingV1(item), true); assert.equal(listing(item), true, ajv.errorsText(listing.errors)) }
  assert.equal(listing({ ...term, page: 99 }), false, 'truncated requires the final exposed page')
  assert.equal(listing({ ...term, nextPage: 100 }), false, 'a truncated page cannot advertise another page')
  const site = { schemaVersion: 1, siteId: 'ter10-en', title: 'Illapa', locale: 'en', market: 'global', logo: null, contact: { email: 'hello@example.test' }, seo: { indexIntent: 'noindex' }, mainNavigation: [{ label: 'Home', pathname: '/' }], footerNavigation: [] }
  assert.equal(isPublicSettingsV1(site), true)
  assert.equal(settings(site), true, ajv.errorsText(settings.errors))
})

test('schema rejects extra fields, invalid discriminators, and private media paths', () => {
  for (const [schema, value] of [[content, { ...publicFixtures[0], privateId: 1 }], [content, { ...publicFixtures[0], collection: 'users' }], [listing, { schemaVersion: 1, siteId: 'x', model: 'tags', page: 1, nextPage: null, truncated: false, items: [{ title: 'X', slug: 'x', parent: null, pathname: '/x/' }] }], [settings, { schemaVersion: 1, siteId: 'x', title: 'X', locale: 'en', market: 'global', logo: null, mainNavigation: [], footerNavigation: [], contact: 'private' }]]) assert.equal(schema(value), false)
  const page = structuredClone(publicFixtures[4])
  page.details.sections.push({ type: 'governed-image', heading: 'Image', image: { title: 'Image', alt: 'Alt', urls: { original: '/assets/private', card: '/public/v1/image?x', hero: '/public/v1/image?x' } } })
  assert.equal(content(page), false)
})

test('wire validators reject external or unsafe internal paths and source schemes', () => {
  const cases = [
    { ...publicFixtures[0], pathname: '//host/' },
    { ...publicFixtures[0], breadcrumbs: [{ pathname: 'javascript:alert(1)', title: 'Unsafe' }] },
    { ...publicFixtures[0], contextualLinks: [{ label: 'Unsafe', target: { collection: 'pages', pathname: '//host/', title: 'Unsafe' } }] },
    { ...publicFixtures[0], body: { type: 'root', children: [{ type: 'link', pathname: '//host/', children: [] }] } },
    { ...publicFixtures[3], details: { ...publicFixtures[3].details,
      sources: [{ label: 'Unsafe', url: 'javascript:alert(1)', consultedAt: '2026-01-01' }] } },
  ]
  for (const value of cases) {
    assert.equal(isPublicContentV1(value), false)
    assert.equal(content(value), false, ajv.errorsText(content.errors))
  }
})

test('a formerly approved external URL is omitted without losing valid settings or disclosing it in logs', async () => {
  const destination = (label, externalUrl) => ({ label, linkKind: 'external', externalUrl })
  const valid = 'https://example.com/valid'
  const stale = 'https://stale.internal/never-log-this'
  const version = { site: 1, title: 'Published settings',
    mainNavigation: [{ ...destination('Parent', stale), subItems: [destination('Child', valid)] }],
    footerColumns: [{ heading: 'Footer', links: [destination('Keep', valid), destination('Omit', stale)] }],
    socialLinks: [{ network: 'instagram', externalUrl: stale }, { network: 'youtube', externalUrl: valid }],
  }
  const fields = Object.keys(version).filter(key => key !== 'site')
  const content_hash = fingerprint(version, fields, 1, 'site-settings')
  const replies = [
    { id: 1, locale: 'pt', market: 'BR' }, { document: '2' }, { document_id: '2', version_id: '3', content_hash },
  ]
  const logs = []
  const ctx = {
    checkBudget: async () => {},
    db: { execute: async () => ({ rows: [replies.shift()] }) },
    payload: {
      collections: { 'site-settings': { config: { custom: { illapaEditorial: { contentFields: fields } } } } },
      findVersions: async () => ({ docs: [{ id: '3', parent: '2', version }] }),
      logger: { warn: entry => logs.push(entry) },
    },
  }
  const response = await publicResponse(() => projectSettingsV2(ctx, 'illapa-pt'))
  assert.equal(response.status, 200)
  const settings = await response.json()
  assert.deepEqual(settings.mainNavigation, [{ kind: 'group', label: 'Parent', children: [
    { kind: 'external', label: 'Child', url: valid },
  ] }])
  assert.deepEqual(settings.footerColumns[0].links, [{ kind: 'external', label: 'Keep', url: valid }])
  assert.deepEqual(settings.socialLinks, [{ network: 'youtube', url: valid }])
  assert.deepEqual(logs, ['social', 'menu', 'menu'].map(source => ({
    msg: 'Published settings external link omitted', siteId: 'illapa-pt', source,
  })))
})

test('real JSON response helper matches exact error envelopes and shared headers', async () => {
  for (const [status, code, message] of [[400, 'INVALID_REQUEST', 'Invalid request'], [404, 'NOT_FOUND', 'Content unavailable'], [503, 'UNAVAILABLE', 'Service unavailable']]) {
    const response = await publicResponse(async () => { throw new PublicReadError(status) })
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0')
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow')
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    const body = await response.json()
    assert.deepEqual(body, { error: { code, message } })
    assert.equal(validate(`Error${status}`)(body), true)
  }
  const response = await publicResponse(async () => publicFixtures[0])
  assert.equal(response.status, 200)
  assert.equal(content(await response.json()), true)
})

test('documented parameters match parser bounds and closed query behavior', () => {
  const url = path => `https://cms.example/public/v1/${path}`
  assert.equal(parsePublicQuery(url('content?siteId=ter10-en&pathname=%2FTOURS%2Ffixture'), 'ter10-en').pathname, '/tours/fixture/')
  assert.equal(parseSettingsQuery(url('settings?siteId=ter10-en'), 'ter10-en'), 'ter10-en')
  assert.equal(parseListingQuery(url('listing?siteId=ter10-en&model=tours&page=100&limit=25'), 'ter10-en').page, 100)
  for (const suffix of ['page=101', 'limit=26', 'page=0']) assert.throws(() => parseListingQuery(url(`listing?siteId=ter10-en&model=tours&${suffix}`), 'ter10-en'), { status: 400 })
  assert.throws(() => parseSettingsQuery(url('settings?siteId=ter10-en&extra=1'), 'ter10-en'), { status: 400 })
  assert.deepEqual(parseImageQuery(url('image?siteId=ter10-en&pathname=%2Fpage%2F&section=99&variant=hero&generation=0123456789abcdef0123456789abcdef'), 'ter10-en').section, 99)
  assert.throws(() => parseImageQuery(url('image?siteId=ter10-en&pathname=%2Fpage%2F&section=100&variant=hero&generation=0123456789abcdef0123456789abcdef'), 'ter10-en'), { status: 400 })
  assert.equal(openapi.paths['/public/v1/listing'].get.parameters.find(p => p.name === 'page').schema.maximum, 100)
})

test('generated client serializes contract operations and propagates exact errors', async () => {
  const seen = []
  const api = new PublicV1Client('https://cms.example', async (url, init) => {
    seen.push([url, init])
    if (url.pathname.endsWith('/listing')) return Response.json({ error: { code: 'NOT_FOUND', message: 'Content unavailable' } }, { status: 404 })
    if (init.method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-type': 'image/webp' } })
    return Response.json(publicFixtures[0])
  })
  assert.equal((await api.getContent({ siteId: 'ter10-en', pathname: '/tours/fixture/' })).collection, 'tours')
  assert.equal(seen[0][0].searchParams.get('pathname'), '/tours/fixture/')
  assert.equal(seen[0][1].cache, 'no-store')
  assert.equal(seen[0][1].redirect, 'error')
  await assert.rejects(api.getListing({ siteId: 'ter10-en', model: 'tours' }), error => error instanceof PublicV1HttpError && error.status === 404 && error.body.error.code === 'NOT_FOUND')
  await api.headImage({ siteId: 'ter10-en', pathname: '/page/', section: 0, variant: 'card', generation: '0123456789abcdef0123456789abcdef' })
  assert.equal(seen[2][1].method, 'HEAD')
})

test('consumer rejects invalid input and unexpected successful responses', async () => {
  let requests = 0
  const api = new PublicV1Client('https://cms.example', async () => { requests++; return Response.json({ leaked: true }) })
  await assert.rejects(api.getListing({ siteId: 'ter10-en', model: 'tags', category: 'inca' }), PublicV1ContractError)
  await assert.rejects(api.getListing({ siteId: 'ter10-en', model: 'tours', page: 101 }), PublicV1ContractError)
  await assert.rejects(api.getContent({ siteId: 'ter10-en', pathname: 'bad' }), PublicV1ContractError)
  assert.equal(requests, 0)
  await assert.rejects(api.getContent({ siteId: 'ter10-en', pathname: '/tours/fixture/' }), PublicV1ContractError)
  const textApi = new PublicV1Client('https://cms.example', async () => new Response('not JSON'))
  await assert.rejects(textApi.getSettings({ siteId: 'ter10-en' }), PublicV1ContractError)
  const imageApi = new PublicV1Client('https://cms.example', async () => new Response('not webp'))
  await assert.rejects(imageApi.getImage({ siteId: 'ter10-en', pathname: '/page/', section: 0, variant: 'card', generation: '0123456789abcdef0123456789abcdef' }), PublicV1ContractError)
})

test('consumer binds successful JSON to requested site, route, model and page', async () => {
  const content = publicFixtures[0]
  for (const changed of [{ siteId: 'other-site' }, { pathname: '/other/' }]) {
    const api = new PublicV1Client('https://cms.example', async () => Response.json({ ...content, ...changed }))
    await assert.rejects(api.getContent({ siteId: content.siteId, pathname: content.pathname }), PublicV1ContractError)
  }
  const listing = { schemaVersion: 1, siteId: content.siteId, model: 'tours', page: 1, nextPage: null, truncated: false, items: [] }
  for (const changed of [{ siteId: 'other-site' }, { model: 'pages' }, { page: 2 }, { truncated: true }]) {
    const api = new PublicV1Client('https://cms.example', async () => Response.json({ ...listing, ...changed }))
    await assert.rejects(api.getListing({ siteId: content.siteId, model: 'tours' }), PublicV1ContractError)
  }
  const overLimit = new PublicV1Client('https://cms.example', async () => Response.json({ ...listing,
    items: Array.from({ length: 11 }, (_, n) => ({ title: 'Fixture', pathname: `/fixture-${n}/`, summary: 'Fixture' })) }))
  await assert.rejects(overLimit.getListing({ siteId: content.siteId, model: 'tours' }), PublicV1ContractError)
  const api = new PublicV1Client('https://cms.example', async () => Response.json({ schemaVersion: 1,
    siteId: 'other-site', title: 'Fixture', locale: 'en', market: 'global', logo: null, mainNavigation: [], footerNavigation: [] }))
  await assert.rejects(api.getSettings({ siteId: content.siteId }), PublicV1ContractError)
})

test('consumer preserves HTTP status and distinguishes network failure and timeout', async () => {
  const params = { siteId: 'ter10-en' }
  const invalidError = new PublicV1Client('https://cms.example', async () => new Response('bad gateway', { status: 503 }))
  await assert.rejects(invalidError.getSettings(params), error => error instanceof PublicV1HttpError && error.status === 503 && error.body === null)
  const disconnected = new PublicV1Client('https://cms.example', async () => { throw new TypeError('offline') })
  await assert.rejects(disconnected.getSettings(params), PublicV1NetworkError)
  const badBase = new PublicV1Client('https://cms.example/prefix/', async () => Response.json({}))
  await assert.rejects(badBase.getSettings(params), PublicV1ContractError)
  const oversizedTimeout = new PublicV1Client('https://cms.example', async () => Response.json({}), 2147483648)
  await assert.rejects(oversizedTimeout.getSettings(params), PublicV1ContractError)
  const hanging = new PublicV1Client('https://cms.example', (_, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))), 5)
  await assert.rejects(hanging.getSettings(params), PublicV1TimeoutError)
  let bodySignal
  const hangingBody = new PublicV1Client('https://cms.example', async (_, init) => {
    bodySignal = init.signal
    return new Response(new ReadableStream({ start() {} }), { headers: { 'content-type': 'application/json' } })
  }, 5)
  await assert.rejects(hangingBody.getSettings(params), PublicV1TimeoutError)
  assert.equal(bodySignal.aborted, true)
})

test('only the additive settings image route accepts favicon uses', () => {
  const params = 'siteId=ter10-en&brand=favicon&variant=card&generation=0123456789abcdef0123456789abcdef'
  const url = 'https://cms.example/public/v2/settings/image?' + params
  assert.throws(() => parseImageQuery(url.replace('/v2/settings/', '/v1/'), 'ter10-en'), { status: 400 })
  assert.equal(parseSettingsImageQuery(url, 'ter10-en').brand, 'favicon')
  assert.throws(() => parseSettingsImageQuery(url + '&brand=favicon', 'ter10-en'), { status: 400 })
  assert.throws(() => parseSettingsImageQuery(url.replace('favicon', 'logo'), 'ter10-en'), { status: 400 })
  assert.throws(() => parseSettingsImageQuery(url, 'ter10-es'), { status: 404 })
  const path = JSON.parse(specV2).paths['/public/v2/settings/image']
  assert.deepEqual(Object.keys(path), ['get', 'head'])
  for (const method of ['get', 'head']) {
    assert.deepEqual(path[method].responses, JSON.parse(spec).paths['/public/v1/image'][method].responses)
    assert.equal(path[method].parameters.find(parameter => parameter.name === 'brand').schema.const, 'favicon')
  }
})

test('image route and spec retain empty errors and no-store headers for GET and HEAD', async () => {
  for (const path of ['v1/image', 'v2/settings/image']) {
    const route = await readFile(new URL(`../src/app/public/${path}/route.ts`, import.meta.url), 'utf8')
    assert.match(route, /export \{ serve as GET, serve as HEAD \}/)
    assert.match(route, /imageResponse\(request, parse(?:Settings)?ImageQuery\)/)
  }
  const source = await readFile(new URL('../src/public/image-response.ts', import.meta.url), 'utf8')
  assert.match(source, /new Response\(null, \{ status, headers \}\)/)
  assert.match(source, /request\.method === 'HEAD' \? null/)
  assert.match(source, /'Cache-Control': 'private, no-store, max-age=0'/)
  assert.match(source, /'X-Robots-Tag': 'noindex, nofollow'/)
  for (const method of ['get', 'head']) for (const status of ['400', '404', '503']) {
    const response = openapi.paths['/public/v1/image'][method].responses[status]
    assert.equal(response.content, undefined)
    assert.equal(response.headers['Cache-Control'].schema.const, 'private, no-store, max-age=0')
  }
  for (const method of ['get', 'head']) for (const [status, response] of Object.entries(openapi.paths['/public/v1/image'][method].responses)) {
    for (const header of ['Content-Security-Policy', 'Content-Type', ...(status === '200' ? ['Content-Length'] : [])]) {
      assert.equal(response.headers[header].required, true, `${method} ${status} ${header}`)
    }
  }
  assert.match(source, /'Content-Security-Policy': "default-src 'none'; sandbox"/)
  assert.match(source, /'Content-Type': 'image\/webp'/)
  assert.match(source, /'Content-Length': String\(bytes\.length\)/)
})

// Deterministic generator: routes assembled from the characters and segments the rules care about.
function routeSamples(count) {
  let state = 41
  const next = bound => (state = (state * 48271) % 2147483647) % bound
  const pieces = ['/', '/', '/', 'a', 'Z', '0', '_', '-', '.', 'admin', 'api', '_next', 'sitemap', 'robots.txt', ' ', '%2F', '?', '#', String.fromCharCode(92), 'ñ', '\n']
  return Array.from({ length: count }, () => (next(8) ? '/' : '') + Array.from({ length: next(9) }, () => pieces[next(pieces.length)]).join(''))
}

test('contract pathname normalizer matches the CMS router and the published input pattern', () => {
  const server = value => { try { return normalizePathname(value) } catch { return null } }
  const pattern = new RegExp(openapi.paths['/public/v1/content'].get.parameters.find(p => p.name === 'pathname').schema.pattern, 'u')
  const samples = ['/', '/tours/fixture/', '/TOURS/Fixture', '/a_b//c--d', '/a/.', '/a/..', '/_a/', '/-a/', '//host/', '', 'tours/', '/admin', '/Sitemap-1.xml/', '/_vercel/x',
    '/x/admin/', `/${'a'.repeat(238)}/`, `/${'a'.repeat(239)}`, `/${'a'.repeat(240)}`, 7, null, undefined, ...routeSamples(20000)]
  let accepted = 0
  for (const sample of samples) {
    const expected = server(sample)
    assert.equal(normalizePublicPathname(sample), expected, JSON.stringify(sample))
    if (expected === null) continue
    accepted++
    assert.equal(pattern.test(sample), true, `the schema accepts what the server accepts: ${JSON.stringify(sample)}`)
    assert.equal(normalizePublicPathname(expected), expected, 'canonical routes are stable')
  }
  assert.ok(accepted > 1000, `${accepted} accepted samples`)
})

test('client sends the canonical route and still binds the response to it', async () => {
  const content = publicFixtures[0]
  const seen = []
  const api = body => new PublicV1Client('https://cms.example', async url => { seen.push(url.searchParams); return Response.json(body) })
  const params = { siteId: content.siteId, pathname: '/TOURS//Fixture' }
  assert.equal((await api(content).getContent(params)).pathname, '/tours/fixture/')
  assert.equal(seen[0].get('pathname'), '/tours/fixture/')
  assert.equal(params.pathname, '/TOURS//Fixture', 'the caller keeps its own object')
  assert.equal(parsePublicQuery(`https://cms.example/public/v1/content?${seen[0]}`, content.siteId).pathname, '/tours/fixture/')
  const underscored = { ...content, pathname: '/tours/inca-trail/' }
  assert.equal((await api(underscored).getContent({ siteId: content.siteId, pathname: '/tours/inca_trail' })).pathname, '/tours/inca-trail/')
  // Neither another route nor the non canonical spelling is an acceptable answer.
  for (const pathname of ['/tours/other/', '/tours/inca_trail/']) {
    await assert.rejects(api({ ...content, pathname }).getContent({ siteId: content.siteId, pathname: '/tours/inca_trail/' }), PublicV1ContractError)
  }
  const empty = { schemaVersion: 1, siteId: content.siteId, model: 'tours', page: 1, nextPage: null, truncated: false, items: [] }
  await api(empty).getListing({ siteId: content.siteId, model: 'tours', related: '/Destinations/Cusco' })
  assert.equal(seen.at(-1).get('related'), '/destinations/cusco/')
  const requests = seen.length
  for (const pathname of ['/admin/', '/a%20b/', '//host/', '/_private/', '/a?b', undefined]) {
    await assert.rejects(api(content).getContent({ siteId: content.siteId, pathname }), PublicV1ContractError, String(pathname))
  }
  await assert.rejects(api(empty).getListing({ siteId: content.siteId, model: 'tours', related: '/api/' }), PublicV1ContractError)
  assert.equal(seen.length, requests, 'rejected routes never reach the network')
})

test('declarative values are bounded the same way in the schema, the consumer and the CMS', () => {
  assert.equal(declarativeIntegerBound, limits.integerBound)
  assert.equal(declarativeFieldsLimit, limits.attributes)
  const record = validate('PublicRecordV1')
  const wire = (type, value) => ({ schemaVersion: 1, siteId: 'ter42-a', type: 'trail', id: '1', typeVersion: 1, fields: [{ key: 'value', label: 'Value', type, value }] })
  const server = (type, value) => {
    try { parseValues([{ key: 'value', label: 'Value', type, required: true, maxLength: null, min: null, max: null, options: null, isPublic: true }], { value }); return true }
    catch { return false }
  }
  for (const value of [0, 1, -1, 2147483647, -2147483647, 2147483648, -2147483648, 1.5, Number.MAX_SAFE_INTEGER, '1', true, null]) {
    const expected = server('integer', value)
    assert.equal(isPublicRecordV1(wire('integer', value)), expected, `integer ${value}`)
    assert.equal(record(wire('integer', value)), expected, `integer schema ${value}`)
  }
  for (const value of ['2026-02-28', '2024-02-29', '0001-01-01', '9999-12-31', '2026-02-29', '2026-02-30', '2026-13-01', '2026-00-10', '0000-01-01', '2026-1-01', '2026-01-01T00:00:00Z', ' 2026-01-01', '', 20260101]) {
    const expected = server('date', value)
    assert.equal(isPublicRecordV1(wire('date', value)), expected, `date ${value}`)
    // JSON Schema `format` is an annotation here: the pattern checks the shape and year,
    // the runtime validator also rejects impossible dates.
    assert.equal(record(wire('date', value)), typeof value === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value), `date schema ${value}`)
  }
  for (const [type, value, valid] of [['text', 'x', true], ['textarea', 'x\ny', true], ['select', 'a', true], ['boolean', false, true],
    ['text', 1, false], ['boolean', 'false', false], ['integer', false, false], ['json', 'x', false]]) {
    assert.equal(record(wire(type, value)), valid, `${type} ${value}`)
    assert.equal(isPublicRecordV1(wire(type, value)), valid, `${type} ${value}`)
  }
  assert.equal(record({ ...wire('text', 'x'), fields: [{ ...wire('text', 'x').fields[0], html: true }] }), false, 'variants stay closed')
})

test('page sections have the same ceiling in the schema, the consumer and the projection', () => {
  const page = publicFixtures[4]
  const sized = length => ({ ...page, details: { ...page.details, sections: Array.from({ length }, () => page.details.sections[0]) } })
  for (const [length, valid] of [[0, true], [pageSectionsLimit, true], [pageSectionsLimit + 1, false]]) {
    assert.equal(isPublicContentV1(sized(length)), valid, String(length))
    assert.equal(content(sized(length)), valid, String(length))
    const rows = { sections: Array.from({ length }, () => ({ blockType: 'prose' })) }
    if (valid) assert.equal(pageSections(rows).length, length)
    else assert.throws(() => pageSections(rows), { status: 503 })
  }
  // A selection or gallery may be empty on the wire; consumers must render that.
  for (const type of ['selection', 'gallery']) {
    const empty = { ...page, details: { ...page.details, sections: [{ type, heading: 'Empty', items: [] }] } }
    assert.equal(isPublicContentV1(empty), true, type)
    assert.equal(content(empty), true, type)
  }
})

test('client exposes only the exact error envelope of the response status', async () => {
  const envelope = status => publicResponse(async () => { throw new PublicReadError(status) }).then(response => response.json())
  for (const status of [400, 404, 503]) {
    const body = await envelope(status)
    assert.equal(isPublicErrorV1(status, body), true)
    const api = new PublicV1Client('https://cms.example', async () => Response.json(body, { status }))
    await assert.rejects(api.getSettings({ siteId: 'ter10-en' }), error => error instanceof PublicV1HttpError &&
      error.status === status && error.code === body.error.code && error.body.error.message === body.error.message)
  }
  const notFound = await envelope(404)
  for (const [status, body] of [[503, notFound], [429, notFound], [404, { ...notFound, stack: 'private' }], [404, { error: { ...notFound.error, detail: 'private' } }],
    [404, { error: { code: 'NOT_FOUND', message: 'other' } }], [404, 'text'], [404, null], [500, { leaked: true }]]) {
    const api = new PublicV1Client('https://cms.example', async () => Response.json(body, { status }))
    await assert.rejects(api.getSettings({ siteId: 'ter10-en' }), error => error instanceof PublicV1HttpError &&
      error.status === status && error.body === null && error.code === null, JSON.stringify([status, body]))
  }
})
