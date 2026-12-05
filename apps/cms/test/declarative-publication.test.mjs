// TER-42 publication: pure rules, evidence, public contract and client. No database.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import Ajv from 'ajv'
import { openapi } from '../../../packages/contracts/public-v1.openapi.mjs'
import { attributeKeyPattern, definitionKeyPattern, parseAttributes } from '../src/declarative/schema.ts'
import { allowedFrom, availableActions, canStart, publicFields, transitionCapability, workflowActions } from '../src/declarative/lifecycle.ts'
import { declarativeFingerprint } from '../src/declarative/evidence.ts'
import {
  declarativeFieldKeyPattern, declarativeFieldTypes, declarativeTypePattern, isPublicRecordsV1, isPublicRecordV1,
} from '../../../packages/contracts/public-declarative-v1.ts'
import { attributeTypes } from '../src/declarative/schema.ts'
import { parseRecordQuery, parseRecordsQuery } from '../src/public/query.ts'

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
    try { return nextResolve(specifier + '.ts', context) } catch { /* Preserve native failure. */ }
  }
  return nextResolve(specifier, context)
} })
const { PublicV1Client, PublicV1ContractError } = await import('../../../packages/contracts/public-v1.client.ts')
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })
const schema = name => ajv.compile({ ...openapi, $ref: `#/components/schemas/${name}` })
const records = schema('PublicRecordsV1'), record = schema('PublicRecordV1')

const attributes = parseAttributes([
  { key: 'title', label: 'Title', type: 'text', required: true, isPublic: true },
  { key: 'secret', label: 'Internal note', type: 'textarea' },
  { key: 'days', label: 'Days', type: 'integer', isPublic: true },
  { key: 'guided', label: 'Guided', type: 'boolean', isPublic: true },
])
const item = { id: '7', typeVersion: 2, fields: [{ key: 'title', label: 'Title', type: 'text', value: 'Salkantay' }, { key: 'days', label: 'Days', type: 'integer', value: 5 }] }
const listing = { schemaVersion: 1, siteId: 'ter42-b', type: 'trail', page: 1, nextPage: null, truncated: false, items: [item] }
const single = { schemaVersion: 1, siteId: 'ter42-b', type: 'trail', ...item }

test('TER-42 fields are private unless explicitly marked public', () => {
  assert.equal(parseAttributes([{ key: 'a', label: 'A', type: 'text' }])[0].isPublic, false)
  assert.equal(parseAttributes([{ key: 'a', label: 'A', type: 'text', isPublic: null }])[0].isPublic, false)
  assert.equal(parseAttributes([{ key: 'a', label: 'A', type: 'text', isPublic: true }])[0].isPublic, true)
  for (const isPublic of ['true', 1, 'yes', {}]) assert.throws(() => parseAttributes([{ key: 'a', label: 'A', type: 'text', isPublic }]), /isPublic/)
})

test('TER-42 projection returns only public attributes with a value, in definition order', () => {
  assert.deepEqual(publicFields(attributes, { title: 'Inca', secret: 'never', days: 4 }), [
    { key: 'title', label: 'Title', type: 'text', value: 'Inca' }, { key: 'days', label: 'Days', type: 'integer', value: 4 }])
  assert.deepEqual(publicFields(attributes, { title: 'Inca', guided: false }).map(field => field.key), ['title', 'guided'])
  assert.deepEqual(publicFields(parseAttributes([{ key: 'x', label: 'X', type: 'text' }]), { x: 'private' }), [])
})

test('TER-42 workflow reuses the TER-9 separation of duties and adds publisher-only retirement', () => {
  assert.deepEqual(workflowActions, ['submit', 'approve', 'reject', 'return', 'publish', 'withdraw', 'archive'])
  assert.deepEqual(transitionCapability, { submit: 'pages.submit', return: 'pages.update', approve: 'pages.approve', reject: 'pages.review', publish: 'pages.publish', withdraw: 'pages.publish', archive: 'pages.publish' })
  assert.equal(canStart('submit', 'draft'), true)
  assert.equal(canStart('submit', 'rejected'), true)
  for (const state of ['in-review', 'approved', 'published']) assert.equal(canStart('submit', state), false)
  assert.equal(canStart('publish', 'in-review'), false)
  assert.equal(canStart('publish', 'approved'), true)
  assert.deepEqual(allowedFrom.return, ['in-review', 'approved', 'rejected'])
  const base = { state: 'in-review', archived: false, published: false, authored: false, siteStatus: 'active' }
  assert.deepEqual(availableActions({ ...base, capabilities: ['pages.approve', 'pages.review'] }), ['approve', 'reject'])
  assert.deepEqual(availableActions({ ...base, capabilities: ['pages.approve', 'pages.review', 'pages.update'], authored: true }), ['return'], 'an author never reviews')
  assert.deepEqual(availableActions({ ...base, capabilities: [] }), [], 'an account without capabilities has no actions')
  assert.deepEqual(availableActions({ ...base, state: 'approved', capabilities: ['pages.publish'], siteStatus: 'draft' }), ['archive'], 'draft sites never publish')
  assert.deepEqual(availableActions({ ...base, state: 'published', capabilities: ['pages.publish'], published: true }), ['withdraw', 'archive'])
  assert.deepEqual(availableActions({ ...base, capabilities: ['pages.submit', 'pages.update', 'pages.approve', 'pages.review', 'pages.publish'], archived: true }), [])
  assert.deepEqual(availableActions({ ...base, capabilities: ['pages.submit', 'pages.update', 'pages.approve', 'pages.review', 'pages.publish'], siteStatus: 'archived' }), [])
})

test('TER-42 revision fingerprints are canonical, bound to identity and pinned', () => {
  const input = { site: 2, entry: 7, revision: 3, definition: 11, values: { title: 'Inca', days: 4 } }
  const pinned = declarativeFingerprint(input)
  assert.match(pinned, /^[a-f0-9]{64}$/)
  assert.equal(declarativeFingerprint({ ...input, values: { days: 4, title: 'Inca' } }), pinned, 'key order is irrelevant')
  for (const change of [{ site: 3 }, { entry: 8 }, { revision: 4 }, { definition: 12 }, { values: { title: 'Inca', days: 5 } }, { values: { title: 'Inca', days: '4' } }]) {
    assert.notEqual(declarativeFingerprint({ ...input, ...change }), pinned, JSON.stringify(change))
  }
  // Stored evidence depends on this exact value; changing the algorithm is a breaking migration.
  assert.equal(pinned, declarativeFingerprint({ definition: 11, entry: 7, revision: 3, site: 2, values: { title: 'Inca', days: 4 } }))
  assert.equal(pinned, '7a474d0ccb8b8c41767cb7b72d50c782110b5f7306787df6f994bbc9fa9dfd75')
})

test('TER-42 wire contract mirrors the CMS definition contract', () => {
  assert.equal(declarativeTypePattern, definitionKeyPattern.source)
  assert.equal(declarativeFieldKeyPattern, attributeKeyPattern.source)
  assert.deepEqual([...declarativeFieldTypes], [...attributeTypes])
})

test('TER-42 public records schema and runtime validator agree and stay closed', () => {
  for (const [check, value] of [[records, listing], [record, single]]) assert.equal(check(value), true, ajv.errorsText(check.errors))
  assert.equal(isPublicRecordsV1(listing), true)
  assert.equal(isPublicRecordV1(single), true)
  const field = item.fields[0]
  const cases = [
    { ...listing, items: [{ ...item, secret: 'x' }] },
    { ...listing, items: [{ ...item, fields: [{ ...field, value: 5 }] }] },
    { ...listing, items: [{ ...item, fields: [{ ...item.fields[1], value: '5' }] }] },
    { ...listing, items: [{ ...item, fields: [{ ...field, type: 'boolean' }] }] },
    { ...listing, items: [{ ...item, fields: [{ ...field, type: 'date', value: 'soon' }] }] },
    { ...listing, items: [{ ...item, fields: [{ ...field, type: 'json' }] }] },
    { ...listing, items: [{ ...item, fields: [{ ...field, key: 'Bad key' }] }] },
    { ...listing, items: [{ ...item, id: 7 }] },
    { ...listing, items: [{ ...item, id: '07' }] },
    { ...listing, type: 'Trail' },
    { ...listing, page: 99, truncated: true },
    { ...listing, page: 100, nextPage: 101 },
    { ...listing, items: Array.from({ length: 26 }, (_, index) => ({ ...item, id: String(index + 1) })) },
    { ...listing, values: {} },
  ]
  for (const value of cases) {
    assert.equal(isPublicRecordsV1(value), false, JSON.stringify(value).slice(0, 160))
    assert.equal(records(value), false, JSON.stringify(value).slice(0, 160))
  }
  assert.equal(isPublicRecordsV1({ ...listing, items: [item, item] }), false, 'duplicate records')
  assert.equal(isPublicRecordV1({ ...single, fields: [field, field] }), false, 'duplicate fields')
  assert.equal(isPublicRecordV1({ ...single, definition: 4 }), false)
  assert.equal(record({ ...single, definition: 4 }), false)
})

test('TER-42 malformed listing items and out-of-range ids are rejected without throwing', async () => {
  const { isPublicRecordsV1, isDeclarativeRecordId, declarativeRecordIdPattern } = await import('../../../packages/contracts/public-declarative-v1.ts')
  const listing = { schemaVersion: 1, siteId: 'ter42-a', type: 'fixture', page: 1, nextPage: null, truncated: false, items: [] }
  for (const entry of [null, 1, 'x', [], undefined]) assert.equal(isPublicRecordsV1({ ...listing, items: [entry] }), false)
  const pattern = new RegExp(declarativeRecordIdPattern, 'u')
  for (const [id, valid] of [['1', true], ['999999999', true], ['2147483647', true], ['2147483639', true], ['2147483648', false],
    ['2147483650', false], ['2150000000', false], ['3000000000', false], ['9999999999', false], ['0', false], ['01', false], ['10000000000', false]]) {
    assert.equal(pattern.test(id), valid, id)
    assert.equal(isDeclarativeRecordId(id), valid, id)
  }
})

test('TER-42 public queries are closed, bounded and allowlisted', () => {
  const url = path => `https://cms.example/public/v1/${path}`
  assert.deepEqual(parseRecordsQuery(url('records?siteId=ter42-b&type=trail'), 'ter42-a, ter42-b'), { siteId: 'ter42-b', type: 'trail', page: 1, limit: 10 })
  assert.deepEqual(parseRecordsQuery(url('records?siteId=ter42-b&type=trail&page=100&limit=25'), 'ter42-b'), { siteId: 'ter42-b', type: 'trail', page: 100, limit: 25 })
  assert.deepEqual(parseRecordQuery(url('record?siteId=ter42-b&type=trail&id=12'), 'ter42-b'), { siteId: 'ter42-b', type: 'trail', id: 12 })
  for (const query of ['records?siteId=ter42-b', 'records?siteId=ter42-b&type=Trail', 'records?siteId=ter42-b&type=trail&page=101',
    'records?siteId=ter42-b&type=trail&limit=26', 'records?siteId=ter42-b&type=trail&page=0', 'records?siteId=ter42-b&type=trail&model=x',
    'records?siteId=ter42-b&type=trail&type=lodge', 'record?siteId=ter42-b&type=trail', 'record?siteId=ter42-b&type=trail&id=0',
    'record?siteId=ter42-b&type=trail&id=2147483648', 'record?siteId=ter42-b&type=trail&id=1&page=1']) {
    const parse = query.startsWith('records') ? parseRecordsQuery : parseRecordQuery
    assert.throws(() => parse(url(query), 'ter42-b'), { status: 400 }, query)
  }
  assert.throws(() => parseRecordsQuery(url('records?siteId=ter42-c&type=trail'), 'ter42-b'), { status: 404 })
  assert.throws(() => parseRecordsQuery(url('records?siteId=ter42-b&type=trail'), ''), { status: 503 })
  const parameters = openapi.paths['/public/v1/records'].get.parameters
  assert.equal(parameters.find(p => p.name === 'limit').schema.maximum, 25)
  assert.equal(parameters.find(p => p.name === 'page').schema.maximum, 100)
})

test('TER-42 generated client validates parameters and binds responses to the request', async () => {
  let requests = 0
  const seen = []
  const api = body => new PublicV1Client('https://cms.example', async url => { requests++; seen.push(url); return Response.json(body) })
  assert.deepEqual(await api(listing).getRecords({ siteId: 'ter42-b', type: 'trail' }), listing)
  assert.equal(seen[0].pathname, '/public/v1/records')
  assert.equal(seen[0].searchParams.get('type'), 'trail')
  assert.deepEqual(await api(single).getRecord({ siteId: 'ter42-b', type: 'trail', id: '7' }), single)
  const before = requests
  await assert.rejects(api(listing).getRecords({ siteId: 'ter42-b', type: 'Bad' }), PublicV1ContractError)
  await assert.rejects(api(listing).getRecords({ siteId: 'ter42-b', type: 'trail', limit: 26 }), PublicV1ContractError)
  await assert.rejects(api(listing).getRecords({ siteId: 'ter42-b', type: 'trail', model: 'tours' }), PublicV1ContractError)
  await assert.rejects(api(single).getRecord({ siteId: 'ter42-b', type: 'trail', id: '0' }), PublicV1ContractError)
  assert.equal(requests, before, 'invalid parameters never reach the network')
  for (const [body, call] of [
    [{ ...listing, siteId: 'other' }, client => client.getRecords({ siteId: 'ter42-b', type: 'trail' })],
    [{ ...listing, type: 'lodge' }, client => client.getRecords({ siteId: 'ter42-b', type: 'trail' })],
    [{ ...listing, page: 2 }, client => client.getRecords({ siteId: 'ter42-b', type: 'trail' })],
    [{ ...listing, items: [item, { ...item, id: '8' }] }, client => client.getRecords({ siteId: 'ter42-b', type: 'trail', limit: 1 })],
    [{ ...single, id: '8' }, client => client.getRecord({ siteId: 'ter42-b', type: 'trail', id: '7' })],
    [{ ...single, fields: [{ key: 'secret', label: 'S', type: 'text', value: 1 }] }, client => client.getRecord({ siteId: 'ter42-b', type: 'trail', id: '7' })],
  ]) {
    await assert.rejects(call(api(body)), PublicV1ContractError)
  }
})
