import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'

const password = 'ter8-disposable-password-20-plus'
const restBase = process.env.CMS_TEST_REST_URL
assert.ok(restBase, 'REST integration is mandatory; start the built CMS and set CMS_TEST_REST_URL')
const logFile = process.env.CMS_TEST_LOG_FILE
assert.ok(logFile, 'CMS_TEST_LOG_FILE is required to verify real server log redaction')
const payload = await getPayload({ config })
const request = (path: string, method = 'GET', token?: string, data?: unknown) => fetch(restBase + '/api/' + path, {
  method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'JWT ' + token } : {}) },
  ...(data === undefined ? {} : { body: JSON.stringify(data) }),
})
const login = async (email: string) => {
  const response = await request('users/login', 'POST', undefined, { email, password })
  assert.equal(response.status, 200)
  return ((await response.json()) as { token: string }).token
}
const denied = async (response: Response) => assert.ok([401, 403, 404].includes(response.status), 'expected access denial, got ' + response.status)

try {
  assert.equal((await payload.count({ collection: 'users' })).totalDocs, 0, 'requires disposable empty DB')
  // Known email, attacker-selected password, explicit admin role and forged context.
  for (const path of ['users', 'users/first-register']) {
    const response = await request(path, 'POST', undefined, {
      email: 'known-bootstrap@example.test', password, role: 'administrator',
      context: { trustedProvisioning: true },
    })
    await denied(response)
    assert.equal((await payload.count({ collection: 'users' })).totalDocs, 0)
  }
  await assert.rejects(() => payload.create({ collection: 'users', overrideAccess: false, data: { email: 'anonymous@example.test', password, role: 'administrator' } }))
  // Two trusted CLI callers cannot both claim the initial account.
  const provisions = await Promise.allSettled([
    provisionAdministrator(payload, 'initial-a@example.test', password),
    provisionAdministrator(payload, 'initial-b@example.test', password),
  ])
  assert.equal(provisions.filter(result => result.status === 'fulfilled').length, 1)
  const initial = provisions.find(result => result.status === 'fulfilled')
  assert.ok(initial?.status === 'fulfilled')
  const administrator = initial.value
  assert.equal(administrator.role, 'administrator')
  await assert.rejects(() => provisionAdministrator(payload, 'again@example.test', password), /empty/)
  const adminUser = { ...administrator, collection: 'users' as const }
  const adminToken = await login(administrator.email)
  const member = await payload.create({ collection: 'users', user: adminUser, overrideAccess: false, data: { email: 'member@example.test', password, role: 'member' } })
  const memberUser = { ...member, collection: 'users' as const }
  const memberToken = await login(member.email)
  const selfUpdate = await payload.update({ collection: 'users', id: member.id, user: memberUser, overrideAccess: false, data: { role: 'administrator' } })
  assert.equal(selfUpdate.role, 'member')
  assert.equal((await request('users/' + member.id, 'GET', memberToken)).status, 200)
  await denied(await request('users/' + administrator.id, 'PATCH', memberToken, { email: 'stolen@example.test' }))

  const siteData = { siteId: 'illapa-en', name: 'International English pilot', market: 'global', primaryLocale: 'en' as const, status: 'draft' as const, domains: [{ hostname: 'example.test', verificationStatus: 'pending' as const }] }
  const site = await payload.create({ collection: 'sites', user: adminUser, overrideAccess: false, data: siteData })
  assert.equal(site.siteId, 'illapa-en')
  assert.equal(site.market, 'global')
  await assert.rejects(() => payload.create({ collection: 'sites', user: adminUser, overrideAccess: false, data: siteData }))
  await assert.rejects(() => payload.create({ collection: 'sites', user: adminUser, overrideAccess: false, data: { ...siteData, siteId: 'INVALID' } }))
  await assert.rejects(() => payload.update({ collection: 'sites', id: site.id, user: adminUser, overrideAccess: false, data: { siteId: 'changed' } }), /immutable/)
  await assert.rejects(() => payload.update({ collection: 'sites', id: site.id, user: adminUser, overrideAccess: false, data: { domains: [{ hostname: 'https://invalid.test', verificationStatus: 'pending' }] } }))
  for (const user of [undefined, memberUser]) {
    await assert.rejects(() => payload.find({ collection: 'sites', user, overrideAccess: false }))
    await assert.rejects(() => payload.create({ collection: 'sites', user, overrideAccess: false, data: { ...siteData, siteId: 'denied' } }))
    await assert.rejects(() => payload.update({ collection: 'sites', id: site.id, user, overrideAccess: false, data: { name: 'Denied' } }))
    await assert.rejects(() => payload.delete({ collection: 'sites', id: site.id, user, overrideAccess: false }))
  }
  for (const token of [undefined, memberToken]) {
    await denied(await request('sites', 'GET', token))
    await denied(await request('sites', 'POST', token, { ...siteData, siteId: 'rest-denied' }))
    await denied(await request('sites/' + site.id, 'PATCH', token, { name: 'Denied' }))
    await denied(await request('sites/' + site.id, 'DELETE', token))
    await denied(await request('users', 'POST', token, { email: 'denied@example.test', password, role: 'administrator' }))
    await denied(await request('users/' + administrator.id, 'DELETE', token))
  }
  // Authorized REST CRUD and server validation.
  const created = await request('sites', 'POST', adminToken, { ...siteData, siteId: 'rest-site' })
  assert.equal(created.status, 201)
  const createdId = ((await created.json()) as { doc: { id: number } }).doc.id
  assert.equal((await request('sites/' + createdId, 'GET', adminToken)).status, 200)
  assert.equal((await request('sites/' + createdId, 'PATCH', adminToken, { name: 'Updated' })).status, 200)
  assert.ok((await request('sites/' + createdId, 'PATCH', adminToken, { siteId: 'changed' })).status >= 400)
  assert.equal((await request('sites/' + createdId, 'DELETE', adminToken)).status, 200)
  // A site with grants cannot be deleted: only PostgreSQL refuses it (the FK sets
  // the grant's site to NULL and the membership audit trigger rejects that change).
  // This is the deterministic database rejection whose redaction is checked below;
  // the last administrator is now refused earlier by the application (409).
  const granted = await payload.create({ collection: 'site-memberships', user: adminUser, overrideAccess: false, data: { user: member.id, site: site.id, role: 'editor' } })
  assert.ok((await request('sites/' + site.id, 'DELETE', adminToken)).status >= 400)
  assert.equal((await payload.findByID({ collection: 'site-memberships', id: granted.id, depth: 0 })).site, site.id)
  await payload.delete({ collection: 'site-memberships', id: granted.id, user: adminUser, overrideAccess: false })
  const secondResponse = await request('users', 'POST', adminToken, { email: 'second-admin@example.test', password, role: 'administrator' })
  assert.equal(secondResponse.status, 201)
  const second = ((await secondResponse.json()) as { doc: { id: number; email: string; role: 'administrator' } }).doc
  // Keep these only in memory. Never print credential values on assertion failure.
  const credentials = await payload.db.pool.query<{ email: string; salt: string; hash: string }>('SELECT email, salt, hash FROM users')
  const secondToken = await login(second.email)
  assert.equal((await request('sites', 'GET', secondToken)).status, 200)
  assert.equal((await request('users/' + second.id, 'PATCH', adminToken, { role: 'member' })).status, 200)
  await denied(await request('sites', 'GET', secondToken))
  await denied(await request('users', 'POST', secondToken, { email: 'revoked-create@example.test', password, role: 'administrator' }))
  await denied(await request('users/refresh-token', 'POST', secondToken))
  const sessions = await payload.db.pool.query('SELECT id FROM users_sessions WHERE _parent_id = $1', [second.id])
  assert.equal(sessions.rowCount, 0, 'revocation must invalidate all pre-existing sessions')
  const reloggedMember = await login(second.email)
  await denied(await request('sites', 'GET', reloggedMember))
  const escalation = await request('users/' + second.id, 'PATCH', reloggedMember, { role: 'administrator' })
  assert.equal(escalation.status, 200)
  assert.equal((await payload.findByID({ collection: 'users', id: second.id })).role, 'member')
  await assert.rejects(() => payload.find({ collection: 'sites', overrideAccess: false, user: { ...second, collection: 'users' } }))
  // Last administrator cannot be demoted or deleted, through REST or Local API.
  assert.ok((await request('users/' + administrator.id, 'PATCH', adminToken, { role: 'member' })).status >= 400)
  assert.ok((await request('users/' + administrator.id, 'DELETE', adminToken)).status >= 400)
  await assert.rejects(() => payload.delete({ collection: 'users', id: administrator.id, user: adminUser, overrideAccess: false }))
  assert.equal((await request('users/' + second.id, 'PATCH', adminToken, { role: 'administrator' })).status, 200)
  const freshSecondToken = await login(second.email)
  // Competing cross-revocations must leave exactly one administrator.
  const revocations = await Promise.all([
    request('users/' + second.id, 'PATCH', adminToken, { role: 'member' }),
    request('users/' + administrator.id, 'PATCH', freshSecondToken, { role: 'member' }),
  ])
  // A caller revoked between collection and field access can receive 200 with
  // role stripped (the same semantics as the self-promotion regression test).
  // Assert the committed role change, not just an HTTP status.
  const revocationResults = await Promise.all(revocations.map(async response => ({
    status: response.status,
    body: await response.json() as { doc?: { role?: string } },
  })))
  assert.equal(revocationResults.filter(result => result.status === 200 && result.body.doc?.role === 'member').length, 1)
  assert.ok(revocationResults.every(result => result.status >= 400 || result.body.doc?.role === 'member' || result.body.doc?.role === 'administrator'))
  let admins = await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } } })
  assert.equal(admins.totalDocs, 1)
  const survivor = admins.docs[0]
  const revoked = survivor.id === administrator.id ? second : administrator
  const revokedToken = revoked.id === administrator.id ? adminToken : freshSecondToken
  await denied(await request('sites', 'GET', revokedToken))
  await payload.update({ collection: 'users', id: revoked.id, data: { role: 'administrator' }, user: { ...survivor, collection: 'users' }, overrideAccess: false })
  const tokens = [await login(administrator.email), await login(second.email)]
  const deletions = await Promise.all([
    request('users/' + second.id, 'DELETE', tokens[0]),
    request('users/' + administrator.id, 'DELETE', tokens[1]),
  ])
  assert.equal(deletions.filter(response => response.status === 200).length, 1)
  admins = await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } } })
  assert.equal(admins.totalDocs, 1)
  const deletedToken = admins.docs[0].id === administrator.id ? tokens[1] : tokens[0]
  await denied(await request('sites', 'GET', deletedToken))
  const serverLogs = await readFile(logFile, 'utf8')
  for (const value of [...credentials.rows.flatMap(row => [row.email, row.salt, row.hash]), password, adminToken, memberToken, secondToken]) {
    assert.ok(value && !serverLogs.includes(value), 'Sensitive authentication material appeared in server logs')
  }
  assert.ok(serverLogs.includes('Database operation failed; details redacted'), 'must observe an actual redacted database rejection')
  assert.ok(!serverLogs.includes('Failed query:') && !serverLogs.includes('params:'), 'raw SQL diagnostics appeared in server logs')
  console.log('TER-8: actual server log scan passed for credential values, JWTs and SQL parameters')
  console.log('TER-8: PostgreSQL + Local API + REST bootstrap, CRUD, revocation, sessions and concurrency passed')
} finally {
  await payload.destroy()
}
