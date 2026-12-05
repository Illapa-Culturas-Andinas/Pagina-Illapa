import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { APIError, createLocalReq, getPayload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { requireGlobalCapability } from '../src/access/permissions'
import { capabilityCatalog } from '../src/access/capabilities'

const database = new URL(process.env.DATABASE_URL ?? '')
assert.equal(database.username, 'illapa_app')
assert.equal(database.pathname, '/illapa_ter45_test')
const origin = new URL(process.env.CMS_TEST_REST_URL ?? '')
assert.ok(['localhost', '127.0.0.1'].includes(origin.hostname))
const password = process.env.ILLAPA_TER45_PASSWORD ?? ''
assert.ok(password.length >= 20)
const payload = await getPayload({ config })
const realm = 'ter45-' + randomUUID().slice(0, 8)
const markets = ['en', 'es', 'pt'] as const
const adminEmail = 'ter45-admin@example.test'
const forbidden = (error: unknown) => error instanceof APIError && error.status === 403
const blockedSQL = (error: unknown) => ['42501', '23514'].includes(String(Reflect.get(error as object, 'code')))
const rich = { root: { type: 'root', version: 1, children: [{ type: 'paragraph', version: 1, children: [{ type: 'text', version: 1, text: 'Prueba de publicación', format: 0, detail: 0, mode: 'normal', style: '' }], direction: null, format: '', indent: 0 }], direction: null, format: '', indent: 0 } }
const content = (title: string, slug: string) => ({
  title, slug, pageKind: 'generic', summary: title, body: rich,
  seo: { title, description: 'Descripción sintética de ' + title, indexIntent: 'noindex' },
})

try {
  const engine = await payload.db.pool.query<{ user: string }>('SELECT current_user AS "user"')
  assert.equal(engine.rows[0]?.user, 'illapa_app')
  const catalog = await payload.db.pool.query<{ capability: keyof typeof capabilityCatalog; scope: string }>(
    'SELECT capability, scope FROM authorization_capability_catalog')
  assert.deepEqual(Object.fromEntries(catalog.rows.map(row => [row.capability, row.scope])),
    Object.fromEntries(Object.entries(capabilityCatalog).map(([name, definition]) => [name, definition.scope])))
  const existing = (await payload.find({ collection: 'users', where: { email: { equals: adminEmail } }, depth: 0 })).docs[0]
  const admin = { ...(existing ?? await provisionAdministrator(payload, adminEmail, password)), collection: 'users' as const }
  const account = async (name: string) => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false,
    data: { email: `${realm}-${name}@example.test`, password, role: 'member' } }), collection: 'users' as const })
  const [delegate, participant, reviewer] = await Promise.all([account('delegate'), account('participant'), account('reviewer')])
  const [en, es, pt] = await Promise.all(markets.map(primaryLocale => payload.create({
    collection: 'sites', user: admin, overrideAccess: false,
    data: { siteId: `${realm}-${primaryLocale}`, name: `Illapa ${primaryLocale.toUpperCase()} ${realm}`, primaryLocale, market: 'global', status: 'active' },
  })))
  const call = async (user: TypedUser, slug: 'pages' | 'categories', input: object) => {
    const fields: readonly string[] = payload.collections[slug].config.custom?.illapaEditorial.contentFields
    return editorialCommand(await createLocalReq({ user }, payload), slug, fields, input)
  }
  const action = (name: string, doc: { id: string; version: string }) => ({ action: name, id: doc.id, expectedVersion: doc.version })
  async function request(path: string, token?: string, method = 'GET', body?: object, cookie?: string) {
    const headers = new Headers({ origin: origin.origin })
    if (token) headers.set('Authorization', 'JWT ' + token)
    if (body) headers.set('Content-Type', 'application/json')
    if (cookie) headers.set('Cookie', cookie)
    return fetch(new URL(path, origin), { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) })
  }
  async function login(email: string) {
    const response = await request('/api/users/login', undefined, 'POST', { email, password })
    assert.equal(response.status, 200)
    const data = await response.json() as { token: string }
    return data.token
  }
  const token = await login(adminEmail)
  const available = await request('/api/editorial/active-site', token)
  assert.equal(available.status, 200)
  const { sites } = await available.json() as { sites: { siteId: string }[] }
  for (const site of [en, es, pt]) {
    assert.ok(sites.some(item => item.siteId === site.siteId))
    const selected = await request('/api/editorial/active-site', token, 'POST', { siteId: site.siteId })
    assert.equal(selected.status, 200)
    assert.match(selected.headers.get('Set-Cookie') ?? '', RegExp(site.siteId))
  }
  const adminGrants = await payload.count({ collection: 'site-memberships', where: { user: { equals: admin.id } }, user: admin, overrideAccess: false })
  assert.equal(adminGrants.totalDocs, 0)
  const category = await call(admin, 'categories', { action: 'create', siteId: es.siteId, content: { title: 'Destinos de prueba' } })
  await call(admin, 'categories', action('publish-direct', category))
  const draft = await call(admin, 'pages', { action: 'create', siteId: es.siteId, content: content('Página directa', 'directa') })
  const edited = await call(admin, 'pages', { ...action('edit', draft), content: { summary: 'Nueva revisión' } })
  assert.equal((await request('/api/pages/editorial', token, 'POST', action('publish-direct', draft))).status, 409)
  const directly = await request('/api/pages/editorial', token, 'POST', action('publish-direct', edited))
  assert.equal(directly.status, 200)
  const published = await payload.db.pool.query('SELECT publication_mode, reviewer_id, actor_id, version_id, content_hash FROM route_events WHERE collection = $1 AND document_id = $2', ['pages', edited.id])
  assert.deepEqual(published.rows[0], { publication_mode: 'direct', reviewer_id: null, actor_id: admin.id, version_id: edited.version,
    content_hash: published.rows[0]?.content_hash })
  assert.match(published.rows[0]?.content_hash, /^[a-f0-9]{64}$/)

  const read = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: realm + ' lectura', scope: 'site', capabilities: ['pages.read'] } })
  const direct = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: realm + ' directa', scope: 'site', capabilities: ['pages.read', 'pages.create', 'pages.publish.direct'] } })
  const manager = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: realm + ' gestión', scope: 'global', capabilities: ['roles.manage', 'memberships.manage'] } })
  await assert.rejects(payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: realm + ' inválido', scope: 'site', capabilities: ['templates.publish'] } }))
  await payload.create({ collection: 'global-grants', user: admin, overrideAccess: false, data: { user: delegate.id, role: manager.id } })
  const grant = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { site: es.id, user: participant.id, authorizationRole: read.id } })
  await assert.rejects(payload.create({ collection: 'site-memberships', user: delegate, overrideAccess: true,
    data: { site: es.id, user: delegate.id, authorizationRole: read.id } }), forbidden)
  await assert.rejects(payload.create({ collection: 'site-memberships', user: delegate, overrideAccess: false,
    data: { site: es.id, user: reviewer.id, authorizationRole: direct.id } }), forbidden)
  await assert.rejects(payload.update({ collection: 'authorization-roles', id: manager.id, user: delegate, overrideAccess: true,
    data: { capabilities: ['roles.manage', 'memberships.manage', 'templates.publish'] } }), forbidden)
  await assert.rejects(payload.create({ collection: 'global-grants', user: admin, overrideAccess: false,
    data: { user: participant.id, role: direct.id } }), forbidden)
  await assert.rejects(requireGlobalCapability(await createLocalReq({ user: participant }, payload), 'templates.publish'), forbidden)
  const memberToken = await login(participant.email)
  assert.equal((await request('/api/editorial/active-site', memberToken, 'POST', { siteId: pt.siteId })).status, 403)
  const sharedRequest = await createLocalReq({ user: participant }, payload)
  const readPublishedPage = (user: TypedUser) => payload.find({ collection: 'pages', req: sharedRequest, user,
    overrideAccess: false, draft: true, depth: 0, where: { id: { equals: edited.id } } })
  assert.equal((await readPublishedPage(participant)).totalDocs, 1)
  assert.equal((await readPublishedPage(delegate)).totalDocs, 0)
  await assert.rejects(call(participant, 'pages', action('publish-direct', edited)), forbidden)
  await payload.update({ collection: 'authorization-roles', id: read.id, user: admin, overrideAccess: false, data: { capabilities: [] } })
  assert.equal((await readPublishedPage(participant)).totalDocs, 0)
  assert.equal((await request('/api/editorial/active-site', memberToken, 'POST', { siteId: es.siteId })).status, 403)
  await payload.update({ collection: 'authorization-roles', id: read.id, user: admin, overrideAccess: false, data: { capabilities: ['pages.read'] } })
  assert.equal((await request('/api/editorial/active-site', memberToken, 'POST', { siteId: es.siteId })).status, 200)
  await payload.update({ collection: 'site-memberships', id: grant.id, user: admin, overrideAccess: false, data: { authorizationRole: direct.id } })
  const candidate = await call(participant, 'pages', { action: 'create', siteId: es.siteId, content: content('Política directa', 'politica') })
  await assert.rejects(call(participant, 'pages', action('publish-direct', candidate)), forbidden)
  await payload.create({ collection: 'editorial-policies', user: admin, overrideAccess: false,
    data: { siteKey: es.siteId, model: 'pages', revision: 1, reviewers: 1, allowDirect: true, directProfiles: ['home'] } })
  await assert.rejects(call(participant, 'pages', action('publish-direct', candidate)), forbidden)
  const enabled = await payload.create({ collection: 'editorial-policies', user: admin, overrideAccess: false,
    data: { siteKey: es.siteId, model: 'pages', revision: 2, reviewers: 1, allowDirect: true, directProfiles: ['generic'] } })
  assert.equal((await request('/api/pages/editorial', memberToken, 'POST', action('publish-direct', candidate))).status, 200)
  await payload.create({ collection: 'editorial-policies', user: admin, overrideAccess: false,
    data: { siteKey: es.siteId, model: 'pages', revision: 3, reviewers: 1, allowDirect: false } })
  assert.equal((await payload.db.pool.query('SELECT policy_id FROM editorial_events WHERE collection = $1 AND document_id = $2 AND publication_mode = $3',
    ['pages', candidate.id, 'direct'])).rows[0]?.policy_id, enabled.id)

  const review = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { site: es.id, user: reviewer.id, role: 'reviewer' } })
  const supervised = await call(admin, 'pages', { action: 'create', siteId: es.siteId, content: content('Versión supervisada', 'supervisada') })
  await call(admin, 'pages', action('submit', supervised))
  await assert.rejects(call(admin, 'pages', action('approve', supervised)), forbidden)
  await call(reviewer, 'pages', action('approve', supervised))
  await payload.delete({ collection: 'site-memberships', id: review.id, user: admin, overrideAccess: false })
  await assert.rejects(call(admin, 'pages', action('publish', supervised)), error => error instanceof APIError && error.status === 409)
  await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { site: es.id, user: reviewer.id, role: 'reviewer' } })
  await call(admin, 'pages', action('publish', supervised))
  const recorded = (await payload.db.pool.query('SELECT publication_mode, reviewer_id, actor_id, content_hash FROM route_events WHERE collection = $1 AND document_id = $2',
    ['pages', supervised.id])).rows[0]
  assert.equal(recorded?.publication_mode, 'reviewed')
  assert.equal(recorded?.reviewer_id, reviewer.id)
  assert.equal(recorded?.actor_id, admin.id)
  assert.match(recorded?.content_hash, /^[a-f0-9]{64}$/)

  const revoke = await request('/api/site-memberships/' + grant.id, token, 'DELETE')
  assert.equal(revoke.status, 200)
  const gone = await request('/api/editorial/active-site', memberToken, 'POST', { siteId: es.siteId })
  assert.equal(gone.status, 403)
  await assert.rejects(payload.update({ collection: 'users', id: admin.id, user: admin, overrideAccess: false,
    data: { role: 'member' } }), error => error instanceof APIError && error.status === 409)
  await assert.rejects(payload.db.pool.query('UPDATE authorization_roles SET capabilities = $2::jsonb WHERE id = $1', [read.id, '[]']), blockedSQL)
  await assert.rejects(payload.db.pool.query('DELETE FROM authorization_role_capabilities WHERE role_id = $1', [read.id]), blockedSQL)
  await assert.rejects(payload.db.pool.query('INSERT INTO global_grants (user_id, role_id) VALUES ($1, $2)', [participant.id, manager.id]), blockedSQL)
  await assert.rejects(payload.db.pool.query('INSERT INTO site_memberships (user_id, site_id, authorization_role_id, created_at, updated_at) VALUES ($1, $2, $3, now(), now())',
    [participant.id, es.id, direct.id]), blockedSQL)
  const forgot = await request('/api/users/forgot-password', undefined, 'POST', { email: participant.email })
  assert.equal(forgot.status, 200)
  const recovery = (await payload.db.pool.query<{ token: string }>('SELECT reset_password_token AS token FROM users WHERE id = $1', [participant.id])).rows[0]?.token
  assert.ok(recovery)
  const reset = await request('/api/users/reset-password', undefined, 'POST', { token: recovery, password: randomUUID() })
  assert.equal(reset.status, 200)
  console.log('TER-45/44: REST, Local API and PostgreSQL as illapa_app; grants, revocation, both publication modes and password recovery')
} finally {
  await payload.destroy()
}
