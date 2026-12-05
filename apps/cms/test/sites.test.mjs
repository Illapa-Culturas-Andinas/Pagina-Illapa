import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Sites } from '../src/collections/Sites.ts'
import { Users } from '../src/collections/Users.ts'
import { Media } from '../src/collections/Media.ts'

const admin = { id: 1, collection: 'users', role: 'administrator' }
const member = { id: 2, collection: 'users', role: 'member' }
const req = (user, current = user) => ({
  user, context: {},
  payload: {
    findByID: async () => current,
    db: {
      beginTransaction: async () => 'tx',
      commitTransaction: async () => {},
      rollbackTransaction: async () => {},
      sessions: { tx: { db: { execute: async () => ({ rows: current?.role === 'administrator' ? [{ capability: 'sites.manage' }] : [] }) } } },
    },
  },
})

test('Sites resolves live authority on every operation', async () => {
  for (const operation of ['read', 'create', 'update', 'delete']) {
    assert.equal(await Sites.access[operation]({ req: req(null) }), false)
    assert.equal(await Sites.access[operation]({ req: req(member) }), false)
    assert.equal(await Sites.access[operation]({ req: req(admin) }), true)
    assert.equal(await Sites.access[operation]({ req: req(admin, member) }), false)
    assert.equal(await Sites.access[operation]({ req: req(admin, null) }), false)
  }
})

test('public first registration cannot bypass the write guard', async () => {
  await assert.rejects(() => Users.hooks.beforeChange[0]({ operation: 'create', data: { email: 'known@example.test', role: 'administrator' }, req: req(null) }), /provisioning required/)
  assert.equal(await Users.access.create({ req: req(null) }), false)
  assert.equal(await Users.access.create({ req: req(member) }), false)
})

test('members have only their own profile and cannot self-promote', async () => {
  assert.deepEqual(await Users.access.read({ req: req(member) }), { id: { equals: 2 } })
  assert.deepEqual(await Users.access.update({ req: req(member) }), { id: { equals: 2 } })
  const role = Users.fields.find(field => field.name === 'role')
  assert.equal(await role.access.update({ req: req(member) }), false)
  assert.equal(await role.access.create({ req: req(member) }), false)
})

test('site identifier, international market and hostname validation', () => {
  const siteId = Sites.fields.find(field => field.name === 'siteId')
  const market = Sites.fields.find(field => field.name === 'market')
  const domains = Sites.fields.find(field => field.name === 'domains')
  const hostname = domains.fields.find(field => field.name === 'hostname')
  for (const value of ['illapa-en', 'illapa-es', 'site2']) assert.equal(siteId.validate(value), true)
  for (const value of ['EN', 'en_us', 'a--', 'es/a']) assert.notEqual(siteId.validate(value), true)
  assert.equal(market.defaultValue, 'global')
  for (const value of ['global', 'PE', 'GB']) assert.equal(market.validate(value), true)
  for (const value of ['us', 'world', '']) assert.notEqual(market.validate(value), true)
  assert.equal(hostname.validate('example.com'), true)
  for (const value of ['https://example.com', 'Example.com', 'example.com/path', 'localhost']) assert.notEqual(hostname.validate(value), true)
})

test('site ID is immutable and domains remain pending', async () => {
  // Async since TER-34: activation is attested inside the same hook.
  const change = Sites.hooks.beforeChange[0]
  await assert.rejects(async () => change({ operation: 'update', originalDoc: { siteId: 'site-a' }, data: { siteId: 'site-b' } }), /immutable/)
  await assert.rejects(async () => change({ operation: 'create', data: { domains: [{ verificationStatus: 'verified' }] } }), /not available/)
})

test('Media requires membership and rejects native mutations for every role', async () => {
  assert.equal(await Media.access.read({ req: req(null) }), false)
  for (const operation of ['create','update','delete']) for (const user of [null, member, admin]) {
    assert.equal(await Media.access[operation]({ req: req(user) }), false)
    assert.throws(() => Media.hooks.beforeOperation[0]({ operation, args: { overrideAccess: true } }))
  }
})
