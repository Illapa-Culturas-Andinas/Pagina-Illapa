import assert from 'node:assert/strict'
import { getPayload } from 'payload'
import config from '../src/payload.config'

const email = 'ter8-bootstrap@example.test'
const password = 'ter8-local-disposable-password'
process.env.PAYLOAD_BOOTSTRAP_ADMIN_EMAIL = email
const payload = await getPayload({ config })

try {
  const existing = await payload.count({ collection: 'users', overrideAccess: true })
  assert.equal(existing.totalDocs, 0, 'integration requires a clean database')

  const administrator = await payload.create({ collection: 'users', data: { email, password }, overrideAccess: false })
  assert.equal(administrator.role, 'administrator')
  delete process.env.PAYLOAD_BOOTSTRAP_ADMIN_EMAIL

  const member = await payload.create({ collection: 'users', data: { email: 'ter8-member@example.test', password }, overrideAccess: false, user: administrator })
  assert.equal(member.role, 'member')
  const selfUpdate = await payload.update({ collection: 'users', id: member.id, data: { role: 'administrator' }, overrideAccess: false, user: member })
  assert.equal(selfUpdate.role, 'member', 'field access must strip self-promotion')
  await assert.rejects(() => payload.delete({ collection: 'users', id: administrator.id, overrideAccess: false, user: administrator }), /last administrator/)

  const site = await payload.create({ collection: 'sites', data: { siteId: 'illapa-en-us', name: 'English pilot', market: 'US', primaryLocale: 'en', status: 'draft', domains: [{ hostname: 'example.test', verificationStatus: 'pending' }] }, overrideAccess: false, user: administrator })
  assert.equal(site.siteId, 'illapa-en-us')
  await assert.rejects(() => payload.create({ collection: 'sites', data: { siteId: site.siteId, name: 'Duplicate', market: 'GB', primaryLocale: 'en' }, overrideAccess: false, user: administrator }))
  await assert.rejects(() => payload.create({ collection: 'sites', data: { siteId: 'INVALID', name: 'Bad ID', market: 'US', primaryLocale: 'en' }, overrideAccess: false, user: administrator }))
  await assert.rejects(() => payload.update({ collection: 'sites', id: site.id, data: { siteId: 'changed' }, overrideAccess: false, user: administrator }), /immutable/)
  await assert.rejects(() => payload.update({ collection: 'sites', id: site.id, data: { domains: [{ hostname: 'example.test', verificationStatus: 'verified' }] }, overrideAccess: false, user: administrator }))

  for (const user of [undefined, member]) {
    await assert.rejects(() => payload.find({ collection: 'sites', overrideAccess: false, user }))
    await assert.rejects(() => payload.create({ collection: 'sites', data: { siteId: 'unauthorized', name: 'Denied', market: 'US', primaryLocale: 'en' }, overrideAccess: false, user }))
    await assert.rejects(() => payload.update({ collection: 'sites', id: site.id, data: { name: 'Denied' }, overrideAccess: false, user }))
    await assert.rejects(() => payload.delete({ collection: 'sites', id: site.id, overrideAccess: false, user }))
  }

  const authorized = await payload.find({ collection: 'sites', overrideAccess: false, user: administrator })
  assert.equal(authorized.totalDocs, 1)

  const restBase = process.env.CMS_TEST_REST_URL
  if (restBase) {
    const login = async (loginEmail: string) => {
      const response = await fetch(`${restBase}/api/users/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: loginEmail, password }) })
      assert.equal(response.status, 200)
      const body = await response.json() as { token: string }
      return body.token
    }
    const memberToken = await login(member.email)
    const adminToken = await login(administrator.email)
    const request = (method: string, token?: string) => fetch(`${restBase}/api/sites${method === 'GET' ? '' : `/${site.id}`}`, { method, headers: token ? { authorization: `JWT ${token}`, 'content-type': 'application/json' } : { 'content-type': 'application/json' }, ...(method === 'PATCH' ? { body: JSON.stringify({ name: 'Denied' }) } : {}) })
    for (const token of [undefined, memberToken]) {
      for (const method of ['GET', 'PATCH', 'DELETE']) assert.equal((await request(method, token)).status, 403)
      assert.equal((await fetch(`${restBase}/api/sites`, { method: 'POST', headers: token ? { authorization: `JWT ${token}`, 'content-type': 'application/json' } : { 'content-type': 'application/json' }, body: JSON.stringify({ siteId: 'rest-denied', name: 'Denied', market: 'US', primaryLocale: 'en' }) })).status, 403)
    }
    assert.equal((await request('GET', adminToken)).status, 200)
  }

  console.log(`TER-8 integration: bootstrap, PostgreSQL uniqueness, validation, Local API access${restBase ? ' and REST access' : ''} passed`)
} finally {
  await payload.destroy()
}
