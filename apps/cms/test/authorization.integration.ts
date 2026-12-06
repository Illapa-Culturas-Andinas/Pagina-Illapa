import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { APIError, createLocalReq, getPayload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { requireGlobalCapability } from '../src/access/permissions'
import { additionalReviewCapability, capabilityCatalog, editorialModelCapability, pageCapabilities } from '../src/access/capabilities'
import { transitionCapability } from '../src/declarative/lifecycle'
import { pageProfiles } from '../src/collections/content/fields'
import { accessibleSites } from '../src/editorial/activeSite'
import { attestAuthorityActor, attestIdentity } from '../src/operations/identityAttestation'
import { sql } from '@payloadcms/db-postgres'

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
  const policyCheck = await payload.db.pool.query<{ profiles: string[] }>(`
    SELECT (regexp_match(pg_get_constraintdef(oid), '<@ ''([[][^'']*[]])''::jsonb'))[1]::jsonb AS profiles
    FROM pg_constraint WHERE conrelid = 'editorial_policies'::regclass AND conname = 'editorial_policy_direct_profiles_check'`)
  const pageKinds = await payload.db.pool.query<{ typname: string; profiles: string[] }>(`
    SELECT typname, array_agg(enumlabel::text ORDER BY enumsortorder) AS profiles
    FROM pg_enum JOIN pg_type ON pg_type.oid = enumtypid
    WHERE typname IN ('enum_pages_page_kind', 'enum__pages_v_version_page_kind') GROUP BY typname`)
  const profiles = pageProfiles.map(profile => profile.value).sort()
  assert.deepEqual(policyCheck.rows[0]?.profiles?.sort(), profiles)
  assert.equal(pageKinds.rowCount, 2)
  for (const row of pageKinds.rows) assert.deepEqual(row.profiles.sort(), profiles, row.typname)
  for (const [preset, capability] of [...Object.entries(additionalReviewCapability), ['reviewer', null], ['otro', null]]) {
    const { rows: [row] } = await payload.db.pool.query('SELECT illapa_extra_review_capability($1) AS capability', [preset])
    assert.equal(row?.capability, capability, String(preset))
  }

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
  // Compare each action with every singleton site capability, including the
  // collection-specific fallback and overlapping native/declarative actions.
  const actions = { read: 'pages.read', ...pageCapabilities, ...transitionCapability }
  const models = ['pages', 'categories', 'tags', 'site-settings', 'declarative-entries']
  for (const [name, definition] of Object.entries(capabilityCatalog)) {
    if (definition.scope !== 'site') continue
    const role = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
      data: { name: realm + ' ' + name, scope: 'site', capabilities: [name] } })
    const membership = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
      data: { site: pt.id, user: reviewer.id, authorizationRole: role.id } })
    const { rows } = await payload.db.pool.query<{ model: string; action: string; allowed: boolean }>(`
      SELECT model, action, illapa_can_editorial($1, $2, model, action) AS allowed
      FROM unnest($3::text[]) AS model CROSS JOIN unnest($4::text[]) AS action`,
    [reviewer.id, pt.id, models, [...Object.keys(actions), 'unknown']])
    for (const { model, action, allowed } of rows) {
      const mapped = Object.hasOwn(actions, action) && actions[action as keyof typeof actions] === name
      const fallback = (action === 'read' || Object.hasOwn(pageCapabilities, action) && action !== 'publish-direct') &&
        editorialModelCapability(model) === name
      assert.equal(allowed, mapped || fallback, `${model} / ${action} / ${name}`)
    }
    await payload.delete({ collection: 'site-memberships', id: membership.id, user: admin, overrideAccess: false })
  }
  for (const [action, capability] of Object.entries(transitionCapability)) {
    if (Object.hasOwn(pageCapabilities, action)) assert.equal(pageCapabilities[action as keyof typeof pageCapabilities], capability)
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
    data: { name: realm + ' gestión', scope: 'global', capabilities: ['roles.manage', 'memberships.manage', 'users.manage'] } })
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
    data: { capabilities: ['roles.manage', 'memberships.manage', 'users.manage', 'templates.publish'] } }), forbidden)
  await assert.rejects(payload.create({ collection: 'global-grants', user: admin, overrideAccess: false,
    data: { user: participant.id, role: direct.id } }), forbidden)
  await assert.rejects(requireGlobalCapability(await createLocalReq({ user: participant }, payload), 'templates.publish'), forbidden)
  const editor = await account('editor')
  const { docs: [existingEditor] } = await payload.find({ collection: 'authorization-roles', user: admin,
    overrideAccess: false, where: { name: { equals: 'editor' } } })
  const accountManager = existingEditor ?? await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: 'editor', scope: 'site', capabilities: [
      'pages.read', 'pages.create', 'pages.update', 'pages.submit', 'pages.review', 'pages.approve', 'pages.publish', 'media.read', 'media.manage',
    ] } })
  await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { site: en.id, user: delegate.id, authorizationRole: accountManager.id } })
  await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { site: en.id, user: editor.id, role: 'editor' } })
  const roleDisplay = async (user: TypedUser) =>
    (await accessibleSites(await createLocalReq({ user }, payload))).find(site => site.id === en.id)?.roleNames
  assert.deepEqual(await roleDisplay(delegate), ['editor'])
  assert.deepEqual(await roleDisplay(editor), ['Editor'])
  const delegateToken = await login(delegate.email)
  const limited = (error: unknown) => forbidden(error) && /El restablecimiento por correo/i.test(String(error))
  const changeAccount = (id: number, data: { password?: string; email?: string; lockUntil?: string }, overrideAccess = false) =>
    payload.update({ collection: 'users', id, user: delegate, data, overrideAccess })
  // An authorized editor is independent even when the manager has every editor capability.
  await assert.rejects(changeAccount(editor.id, { password: randomUUID() }), limited)
  const emailChange = await request('/api/users/' + editor.id, delegateToken, 'PATCH', { email: realm + '-alternate@example.test' })
  assert.equal(emailChange.status, 403)
  assert.match(await emailChange.text(), /restablecimiento por correo/)
  assert.equal((await request('/api/users/unlock', delegateToken, 'POST', { email: editor.email })).status, 403)
  await assert.rejects(changeAccount(editor.id, { lockUntil: new Date(Date.now() + 60_000).toISOString() }, true), limited)
  assert.equal((await payload.findByID({ collection: 'users', id: editor.id })).email, editor.email)

  const attestLock = (id: number, until: string) => payload.db.drizzle.transaction(async db => {
    await attestIdentity(db)
    await attestAuthorityActor(db, delegate.id)
    await db.execute(sql`UPDATE users SET lock_until = ${until}::timestamptz WHERE id = ${id}`)
  })
  await assert.rejects(attestLock(editor.id, new Date(Date.now() + 60_000).toISOString()),
    error => error instanceof Error && error.cause instanceof Error &&
    blockedSQL(error.cause) && /restablecimiento por correo/.test(error.cause.message))
  const globalTarget = await account('global-assignment')
  const emptyGlobal = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: realm + ' concesión sin capacidades', scope: 'global', capabilities: [] } })
  await payload.create({ collection: 'global-grants', user: admin, overrideAccess: false,
    data: { user: globalTarget.id, role: emptyGlobal.id } })
  await assert.rejects(changeAccount(globalTarget.id, { password: randomUUID() }), limited)
  const policyTarget = await account('delegated-policy')
  await payload.create({ collection: 'policy-delegations', user: admin, overrideAccess: false,
    data: { siteKey: en.siteId, user: policyTarget.id, decision: 'grant' } })
  await assert.rejects(changeAccount(policyTarget.id, { password: randomUUID() }), limited)

  const ownDraft = await call(delegate, 'pages', { action: 'create', siteId: en.siteId, content: content('Independencia', 'independencia') })
  await call(delegate, 'pages', action('submit', ownDraft))
  await assert.rejects(call(delegate, 'pages', action('approve', ownDraft)), forbidden)
  await assert.rejects(call(delegate, 'pages', action('publish', ownDraft)), error => error instanceof APIError && error.status === 409)

  const suspended = await payload.create({ collection: 'users', user: delegate, overrideAccess: false,
    data: { email: realm + '-sin-concesiones@example.test', password, role: 'member' } })
  const updatedEmail = realm + '-cuenta-actualizada@example.test'
  const until = new Date(Date.now() + 60_000).toISOString()
  await changeAccount(suspended.id, { email: updatedEmail, password: randomUUID() })
  await attestLock(suspended.id, until)
  const unlock = await request('/api/users/unlock', delegateToken, 'POST', { email: updatedEmail })
  assert.equal(unlock.status, 200, await unlock.text())
  await payload.delete({ collection: 'users', id: suspended.id, user: delegate, overrideAccess: false })
  const accountEvents = (id: number) => payload.db.pool.query(`SELECT id, actor_id, operation, before_data, after_data
    FROM authorization_events WHERE entity = 'users' AND COALESCE(after_data->>'id', before_data->>'id') = $1 ORDER BY id`, [String(id)])
  const { rows: accountAudit } = await accountEvents(suspended.id)
  assert.deepEqual(accountAudit.map(row => [row.actor_id, row.operation]), [
    [delegate.id, 'INSERT'], [delegate.id, 'UPDATE'], [delegate.id, 'UPDATE'], [delegate.id, 'UPDATE'], [delegate.id, 'DELETE'],
  ])
  assert.deepEqual(Object.keys(accountAudit[1].after_data).sort(), ['credentials_changed', 'email', 'id', 'lock_until', 'role'])
  assert.equal(accountAudit[1].after_data.credentials_changed, true)
  assert.equal(accountAudit[1].after_data.email, updatedEmail)
  assert.equal(new Date(accountAudit[2].after_data.lock_until).toISOString(), until)
  assert.equal(accountAudit[3].after_data.lock_until, null)
  await assert.rejects(payload.db.pool.query('DELETE FROM authorization_events WHERE id=$1', [accountAudit[1].id]), blockedSQL)
  assert.deepEqual((await accountEvents(editor.id)).rows.map(row => row.operation), ['INSERT'])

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
  const elevated = await account('elevated')
  await payload.update({ collection: 'users', id: elevated.id, user: admin, overrideAccess: false, data: { role: 'administrator' } })
  const roleChange = (await accountEvents(elevated.id)).rows.at(-1)
  assert.equal(roleChange?.actor_id, admin.id)
  assert.equal(roleChange?.before_data.role, 'member')
  assert.equal(roleChange?.after_data.role, 'administrator')
  await payload.update({ collection: 'users', id: elevated.id, user: admin, overrideAccess: false, data: { role: 'member' } })

  const archivedPolicy = await payload.create({ collection: 'editorial-policies', user: admin, overrideAccess: false,
    data: { siteKey: pt.siteId, model: 'pages', revision: 1, reviewers: 1 } })
  await payload.update({ collection: 'sites', id: pt.id, user: admin, overrideAccess: false, data: { status: 'archived' } })
  assert.equal((await request('/api/editorial-policies/' + archivedPolicy.id, token, 'GET', undefined, 'illapa-active-site=' + es.siteId)).status, 200)
  assert.ok([403, 404].includes((await request('/api/editorial-policies/' + archivedPolicy.id, delegateToken)).status))
  await assert.rejects(payload.create({ collection: 'editorial-policies', user: admin, overrideAccess: false,
    data: { siteKey: pt.siteId, model: 'pages', revision: 2, reviewers: 1 } }), error => error instanceof APIError && [403, 409].includes(error.status))
  await assert.rejects(payload.update({ collection: 'editorial-policies', id: archivedPolicy.id, user: admin,
    overrideAccess: false, data: { reviewers: 2 } }), forbidden)
  await assert.rejects(payload.delete({ collection: 'editorial-policies', id: archivedPolicy.id, user: admin, overrideAccess: false }), forbidden)

  const forgot = await request('/api/users/forgot-password', undefined, 'POST', { email: editor.email })
  assert.equal(forgot.status, 200)
  const recovery = (await payload.db.pool.query<{ token: string }>('SELECT reset_password_token AS token FROM users WHERE id = $1', [editor.id])).rows[0]?.token
  assert.ok(recovery)
  const reset = await request('/api/users/reset-password', undefined, 'POST', { token: recovery, password: randomUUID() })
  assert.equal(reset.status, 200)
  const recoveryAudit = (await accountEvents(editor.id)).rows.at(-1)
  assert.equal(recoveryAudit?.after_data.credentials_changed, true)
  assert.equal(recoveryAudit?.actor_id, editor.id)
  console.log('TER-45/44: REST, Local API and PostgreSQL as illapa_app; grants, revocation, both publication modes and password recovery')
} finally {
  await payload.destroy()
}
