import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { Sites } from '../src/collections/Sites.ts'
import { Users } from '../src/collections/Users.ts'
import { Media } from '../src/collections/Media.ts'

const admin = { id: '1', role: 'administrator' }
const member = { id: '2', role: 'member' }
const siteChange = Sites.hooks.beforeChange[0]
const userChange = Users.hooks.beforeChange[0]
const originalEmail = process.env.PAYLOAD_BOOTSTRAP_ADMIN_EMAIL
after(() => { process.env.PAYLOAD_BOOTSTRAP_ADMIN_EMAIL = originalEmail })

test('Sites denies anonymous and ordinary users in every operation', () => {
  for (const operation of ['read', 'create', 'update', 'delete']) {
    assert.equal(Sites.access[operation]({ req: { user: null } }), false)
    assert.equal(Sites.access[operation]({ req: { user: member } }), false)
    assert.equal(Sites.access[operation]({ req: { user: admin } }), true)
  }
})

test('site identifiers and hostnames reject malformed values', () => {
  const siteId = Sites.fields.find(field => field.name === 'siteId')
  const domains = Sites.fields.find(field => field.name === 'domains')
  const hostname = domains.fields.find(field => field.name === 'hostname')
  for (const value of ['en-us', 'illapa-english', 'site2']) assert.equal(siteId.validate(value), true)
  for (const value of ['EN', 'en_us', 'a--', 'es/a']) assert.notEqual(siteId.validate(value), true)
  assert.equal(hostname.validate('example.com'), true)
  for (const value of ['https://example.com', 'Example.com', 'example.com/path', 'localhost']) assert.notEqual(hostname.validate(value), true)
})

test('site ID cannot change and unverified domains cannot be marked verified', async () => {
  assert.throws(() => siteChange({ operation: 'update', originalDoc: { siteId: 'site-a' }, data: { siteId: 'site-b' } }), /immutable/)
  assert.throws(() => siteChange({ operation: 'create', data: { domains: [{ verificationStatus: 'verified' }] } }), /not available/)
  assert.equal(siteChange({ operation: 'create', data: { siteId: 'site-a', domains: [{ verificationStatus: 'pending' }] } }).siteId, 'site-a')
})

test('bootstrap requires an explicit email and empty user table', async () => {
  process.env.PAYLOAD_BOOTSTRAP_ADMIN_EMAIL = 'bootstrap@example.com'
  const req = totalDocs => ({ user: null, payload: { count: async () => ({ totalDocs }) } })
  assert.equal(await Users.access.create({ req: req(0), data: { email: 'bootstrap@example.com' } }), true)
  assert.equal(await Users.access.create({ req: req(1), data: { email: 'bootstrap@example.com' } }), false)
  assert.equal(await Users.access.create({ req: req(0), data: { email: 'other@example.com' } }), false)
  const data = await userChange({ operation: 'create', data: { email: 'bootstrap@example.com' }, req: req(0) })
  assert.equal(data.role, 'administrator')
})

test('members cannot promote themselves or administer Sites', async () => {
  const req = { user: member, payload: { count: async () => ({ totalDocs: 2 }) } }
  await assert.rejects(() => userChange({ operation: 'update', data: { role: 'administrator' }, originalDoc: { role: 'member' }, req }), /denied/)
  assert.equal(Users.access.update({ req, id: '2' }), true)
  assert.equal(Users.access.update({ req, id: '1' }), false)
  assert.equal(Sites.access.update({ req }), false)
})

test('existing Media access still requires authentication', () => {
  for (const operation of ['read', 'create', 'update', 'delete']) {
    assert.equal(Media.access[operation]({ req: { user: null } }), false)
    assert.equal(Media.access[operation]({ req: { user: member } }), true)
  }
})

test('administrator authority cannot be removed through the API', async () => {
  const req = { user: admin, payload: { findByID: async () => admin } }
  await assert.rejects(() => userChange({ operation: 'update', data: { role: 'member' }, originalDoc: { role: 'administrator' }, req }), /cannot be removed/)
  await assert.rejects(() => Users.hooks.beforeDelete[0]({ id: admin.id, req }), /cannot be deleted/)
})
