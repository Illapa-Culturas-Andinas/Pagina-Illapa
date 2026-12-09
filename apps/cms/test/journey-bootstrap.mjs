/**
 * From-empty journey, steps 1-4: starting from a database that contains only the
 * initial administrator (scripts/provision-admin.ts), build the organisation the
 * way an operator would, through the CMS REST API with the administrator's session:
 * three market sites, accounts, system roles, per-site memberships, a second global
 * administrator and a custom role that is assigned and revoked. No Local API seed.
 * Password comes from the environment and is never printed.
 */
import assert from 'node:assert/strict'

const base = process.env.CMS_BASE_URL ?? 'http://127.0.0.1:3001'
const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
assert.ok(password.length >= 20, 'ILLAPA_E2E_PASSWORD (20+ characters) is required')
const headers = { 'content-type': 'application/json', origin: new URL(base).origin }
let token = ''
async function call(method, path, body, expected) {
  const response = await fetch(base + path, { method, headers: { ...headers, ...(token ? { authorization: 'JWT ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const json = await response.json().catch(() => ({}))
  assert.ok(expected.includes(response.status), `${method} ${path} -> ${response.status} ${JSON.stringify(json).slice(0, 160)}`)
  return json
}
const login = async email => { const result = await call('POST', '/api/users/login', { email, password }, [200]); token = result.token }

await login(`${prefix}-admin@example.test`)
const sites = {}
for (const [siteId, name, primaryLocale] of [['illapa-en', 'Illapa English', 'en'], ['illapa-es', 'Illapa Español', 'es'], ['illapa-pt', 'Illapa Português', 'pt']]) {
  sites[siteId] = (await call('POST', '/api/sites', { siteId, name, primaryLocale, market: 'global', status: 'active' }, [201])).doc.id
}
const account = async (name, role = 'member') => {
  const created = await call('POST', '/api/users', { email: `${prefix}-${name}@example.test`, password }, [201])
  await call('PATCH', '/api/users/' + created.doc.id, { role }, [200])
  return created.doc.id
}
const users = {}
for (const name of ['editor', 'reviewer', 'publisher', 'outsider', 'ptonly']) users[name] = await account(name)
users.admin2 = await account('admin2', 'administrator')
for (const [siteId, id] of Object.entries(sites)) {
  for (const [name, role] of [['editor', 'editor'], ['reviewer', 'reviewer'], ['publisher', 'publisher']]) {
    await call('POST', '/api/site-memberships', { user: users[name], site: id, role }, [201])
  }
  if (siteId === 'illapa-pt') await call('POST', '/api/site-memberships', { user: users.ptonly, site: id, role: 'editor' }, [201])
}
// Custom role: assigned, effective, then revoked.
const custom = (await call('POST', '/api/authorization-roles', { name: 'Redacción de categorías (recorrido)', scope: 'site', capabilities: ['pages.read', 'categories.manage'] }, [201])).doc.id
const grant = (await call('POST', '/api/site-memberships', { user: users.outsider, site: sites['illapa-es'], authorizationRole: custom }, [201])).doc.id
const probe = async () => {
  const admin = token
  await login(`${prefix}-outsider@example.test`)
  const response = await fetch(base + '/api/editorial/workspace?siteId=illapa-es', { headers: { authorization: 'JWT ' + token } })
  token = admin
  return response.status
}
assert.equal(await probe(), 200, 'the assigned custom role grants read access to its site only')
await call('DELETE', '/api/site-memberships/' + grant, undefined, [200])
assert.notEqual(await probe(), 200, 'revoking the membership removes the access')
console.log('Journey bootstrap: 3 sites, 7 accounts, memberships and a custom role assigned and revoked through the REST API')
