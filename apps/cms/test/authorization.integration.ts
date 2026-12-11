import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { APIError, createLocalReq, getPayload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { requireGlobalCapability } from '../src/access/permissions'
import { auditPageSize, readAccessAudit, readEffectivePermissions } from '../src/admin/users/authorityRead'
import { accountManagementCompatible } from '../src/access/separationOfDuties'
import { additionalReviewCapability, capabilityCatalog, editorialModelCapability, pageCapabilities } from '../src/access/capabilities'
import { transitionCapability } from '../src/declarative/lifecycle'
import { pageProfiles } from '../src/collections/content/fields'
import { accessibleSites } from '../src/editorial/activeSite'
import { attestAuthorityActor, attestIdentity } from '../src/operations/identityAttestation'
import { sql } from '@payloadcms/db-postgres'
import { fixtureOwnerPool } from './owner-fixture'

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
  const { rows: compatible } = await payload.db.pool.query<{ capability: string }>(`
    SELECT capability FROM authorization_capability_catalog
    WHERE illapa_account_management_compatible(capability) ORDER BY capability`)
  assert.deepEqual(compatible.map(row => row.capability), [...accountManagementCompatible].sort())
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
  const [delegate, userManager, participant, reviewer] = await Promise.all([
    account('delegate'), account('user-manager'), account('participant'), account('reviewer'),
  ])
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
      const settings = model === 'site-settings'
      const settingsDraftAction = settings && ['create', 'edit', 'submit', 'return'].includes(action)
      const mapped = settingsDraftAction ? name === 'settings.manage' :
        Object.hasOwn(actions, action) && actions[action as keyof typeof actions] === name
      const fallback = (action === 'read' || !settings && Object.hasOwn(pageCapabilities, action) && action !== 'publish-direct') &&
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
    data: { name: realm + ' accesos', scope: 'global', capabilities: ['roles.manage', 'memberships.manage'] } })
  const directory = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: realm + ' cuentas', scope: 'global', capabilities: ['users.manage', 'audit.read'] } })
  await assert.rejects(payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: realm + ' inválido', scope: 'site', capabilities: ['templates.publish'] } }))
  await payload.create({ collection: 'global-grants', user: admin, overrideAccess: false, data: { user: delegate.id, role: manager.id } })
  await payload.create({ collection: 'global-grants', user: admin, overrideAccess: false,
    data: { user: delegate.id, role: directory.id } })
  const directoryGrant = await payload.create({ collection: 'global-grants', user: admin, overrideAccess: false,
    data: { user: userManager.id, role: directory.id } })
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
  let editorGrant = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { site: en.id, user: editor.id, role: 'editor' } })
  const roleDisplay = async (user: TypedUser) =>
    (await accessibleSites(await createLocalReq({ user }, payload))).find(site => site.id === en.id)?.roleNames
  assert.deepEqual(await roleDisplay(delegate), ['editor'])
  assert.deepEqual(await roleDisplay(editor), ['Editor'])
  const delegateToken = await login(delegate.email)
  const managerToken = await login(userManager.email)
  const deniedSQL = (message: RegExp) => (error: unknown) =>
    error instanceof Error && error.cause instanceof Error && blockedSQL(error.cause) && message.test(error.cause.message)
  const changeAccount = (user: TypedUser, id: number, data: { password?: string; email?: string }, overrideAccess = false) =>
    payload.update({ collection: 'users', id, user, data, overrideAccess })
  const asActor = (actor: number, statement: ReturnType<typeof sql>) => payload.db.drizzle.transaction(async db => {
    await attestIdentity(db)
    await attestAuthorityActor(db, actor)
    return db.execute(statement)
  })
  const managerCapability = (user: TypedUser) => payload.db.pool.query<{ allowed: boolean }>(
    "SELECT illapa_has_global_capability($1, 'users.manage') AS allowed", [user.id]).then(({ rows }) => rows[0]?.allowed)
  assert.equal(await managerCapability(delegate), false)
  assert.equal(await managerCapability(userManager), true)
  assert.equal(await managerCapability(admin), true)
  await assert.rejects(requireGlobalCapability(await createLocalReq({ user: delegate }, payload), 'users.manage'), forbidden)

  const protectedUnlock = await request('/api/users/unlock', managerToken, 'POST', { email: editor.email })
  const missingUnlock = await request('/api/users/unlock', managerToken, 'POST', { email: realm + '-missing@example.test' })
  assert.equal(protectedUnlock.status, 403)
  assert.equal(missingUnlock.status, 403)
  assert.deepEqual(await protectedUnlock.json(), await missingUnlock.json())
  await assert.rejects(changeAccount(userManager, editor.id, { password: randomUUID() }, true), forbidden)

  // R3. The access delegate can revoke and restore the editor role. Neither
  // the access delegate nor the account manager can change the credentials
  // or recovery address during the interval with no assignments.
  await payload.delete({ collection: 'site-memberships', id: editorGrant.id, user: delegate, overrideAccess: false })
  for (const operator of [delegate, userManager]) {
    await assert.rejects(changeAccount(operator, editor.id, { password: randomUUID() }, true), forbidden)
    await assert.rejects(changeAccount(operator, editor.id, { email: realm + '-alternate@example.test' }, true), forbidden)
    await assert.rejects(asActor(operator.id, sql`UPDATE users SET hash = 'fixture-change' WHERE id = ${editor.id}`),
      deniedSQL(/gestión delegada de cuentas/))
    await assert.rejects(asActor(operator.id, sql`UPDATE users SET email = 'fixture-change@example.test' WHERE id = ${editor.id}`),
      deniedSQL(/gestión delegada de cuentas/))
  }
  editorGrant = await payload.create({ collection: 'site-memberships', user: delegate, overrideAccess: false,
    data: { site: en.id, user: editor.id, role: 'editor' } })
  assert.ok(editorGrant.id)
  assert.equal((await payload.findByID({ collection: 'users', id: editor.id })).email, editor.email)
  assert.ok(await login(editor.email))

  // A delegate cannot create a second identity, even with a valid actor
  // attestation or overrideAccess enabled.
  for (const operator of [delegate, userManager]) {
    await assert.rejects(payload.create({ collection: 'users', user: operator, overrideAccess: true,
      data: { email: realm + '-unavailable@example.test', password, role: 'member' } }), forbidden)
  }
  for (const actor of [delegate.id, userManager.id, 0]) {
    await assert.rejects(asActor(actor, sql`INSERT INTO users (email, role)
      VALUES ('fixture-unavailable@example.test', 'member')`), deniedSQL(/alta de cuentas/))
  }
  await assert.rejects(asActor(delegate.id, sql`UPDATE users SET role = 'administrator' WHERE id = ${delegate.id}`),
    deniedSQL(/cambiar el rol de sistema/))
  const globalTarget = await account('global-assignment')
  const emptyGlobal = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: realm + ' concesión sin capacidades', scope: 'global', capabilities: [] } })
  await payload.create({ collection: 'global-grants', user: admin, overrideAccess: false,
    data: { user: globalTarget.id, role: emptyGlobal.id } })
  await assert.rejects(changeAccount(userManager, globalTarget.id, { password: randomUUID() }, true), forbidden)
  const policyTarget = await account('delegated-policy')
  await payload.create({ collection: 'policy-delegations', user: admin, overrideAccess: false,
    data: { siteKey: en.siteId, user: policyTarget.id, decision: 'grant' } })
  await assert.rejects(changeAccount(userManager, policyTarget.id, { password: randomUUID() }, true), forbidden)

  const ownDraft = await call(delegate, 'pages', { action: 'create', siteId: en.siteId, content: content('Independencia', 'independencia') })
  await call(delegate, 'pages', action('submit', ownDraft))
  await assert.rejects(call(delegate, 'pages', action('approve', ownDraft)), forbidden)
  await assert.rejects(call(delegate, 'pages', action('publish', ownDraft)), error => error instanceof APIError && error.status === 409)

  const suspended = await account('unassigned')
  const until = new Date(Date.now() + 60_000).toISOString()
  await asActor(admin.id, sql`UPDATE users SET lock_until = ${until}::timestamptz WHERE id = ${suspended.id}`)
  const unlock = await request('/api/users/unlock', managerToken, 'POST', { email: suspended.email })
  assert.equal(unlock.status, 200, await unlock.text())
  await payload.delete({ collection: 'users', id: suspended.id, user: userManager, overrideAccess: false })
  const accountEvents = (id: number) => payload.db.pool.query(`SELECT id, actor_id, operation, before_data, after_data
    FROM authorization_events WHERE entity = 'users' AND COALESCE(after_data->>'id', before_data->>'id') = $1 ORDER BY id`, [String(id)])
  const { rows: accountAudit } = await accountEvents(suspended.id)
  assert.deepEqual(accountAudit.map(row => [row.actor_id, row.operation]), [
    [admin.id, 'INSERT'], [admin.id, 'UPDATE'], [userManager.id, 'UPDATE'], [userManager.id, 'DELETE'],
  ])
  assert.equal(new Date(accountAudit[1].after_data.lock_until).toISOString(), until)
  assert.equal(accountAudit[2].after_data.lock_until, null)
  await assert.rejects(payload.db.pool.query('DELETE FROM authorization_events WHERE id=$1', [accountAudit[1].id]), blockedSQL)
  assert.deepEqual((await accountEvents(editor.id)).rows.map(row => row.operation), ['INSERT'])

  // The same session observes a conflicting assignment in another scope,
  // including a later role edit and historical policy delegation.
  const actorSessionUnlock = () => request('/api/users/unlock', managerToken, 'POST', { email: globalTarget.email })
  const latent = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { site: pt.id, user: userManager.id, authorizationRole: read.id } })
  assert.equal(await managerCapability(userManager), true)
  await payload.update({ collection: 'authorization-roles', id: read.id, user: admin, overrideAccess: false,
    data: { capabilities: ['pages.read', 'pages.approve'] } })
  assert.equal(await managerCapability(userManager), false)
  assert.equal((await actorSessionUnlock()).status, 403)
  await payload.update({ collection: 'authorization-roles', id: read.id, user: admin, overrideAccess: false,
    data: { capabilities: ['pages.read'] } })
  await payload.delete({ collection: 'site-memberships', id: latent.id, user: admin, overrideAccess: false })
  for (const decision of ['grant', 'revoke'] as const) {
    await payload.create({ collection: 'policy-delegations', user: admin, overrideAccess: false,
      data: { siteKey: pt.siteId, user: userManager.id, decision } })
    assert.equal(await managerCapability(userManager), decision === 'revoke')
  }
  const unassigned = await account('authority-race')
  const role = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: realm + ' suspendido', scope: 'site', capabilities: [] } })
  await asActor(admin.id, sql`UPDATE users SET lock_until = ${until}::timestamptz WHERE id = ${unassigned.id}`)
  let unlockPid!: number
  let concurrentUnlock!: ReturnType<typeof asActor>
  await payload.db.drizzle.transaction(async db => {
    await attestIdentity(db)
    await attestAuthorityActor(db, admin.id)
    await db.execute(sql`INSERT INTO site_memberships (user_id, site_id, authorization_role_id)
      VALUES (${unassigned.id}, ${pt.id}, ${role.id})`)
    concurrentUnlock = payload.db.drizzle.transaction(async contender => {
      await attestIdentity(contender)
      await attestAuthorityActor(contender, userManager.id)
      const { rows } = await contender.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`)
      unlockPid = rows[0].pid
      return contender.execute(sql`UPDATE users SET lock_until = null, login_attempts = 0 WHERE id = ${unassigned.id}`)
    })
    void concurrentUnlock.catch(() => {})
    for (let attempt = 0; attempt < 100; attempt++) {
      if (unlockPid) {
        const { rows } = await db.execute<{ blocked: boolean }>(sql`
          SELECT pg_backend_pid() = ANY(pg_blocking_pids(${unlockPid})) AS blocked`)
        if (rows[0]?.blocked) return
      }
      await delay(25)
    }
    assert.fail('The account operation must wait for the concurrent assignment')
  })
  await assert.rejects(concurrentUnlock, deniedSQL(/No se puede desbloquear/))

  const unlocked = await account('active-session')
  const unlockRequest = () => request('/api/users/unlock', managerToken, 'POST', { email: unlocked.email })
  assert.equal((await unlockRequest()).status, 200)
  await payload.delete({ collection: 'global-grants', user: admin, overrideAccess: false, id: directoryGrant.id })
  assert.equal((await unlockRequest()).status, 403)
  await assert.rejects(payload.db.pool.query('ALTER TABLE users DISABLE TRIGGER illapa_user_authority_write'), blockedSQL)
  await assert.rejects(payload.db.pool.query("INSERT INTO authorization_events (entity, operation) VALUES ('users', 'INSERT')"), blockedSQL)
  await assert.rejects(payload.db.pool.query("UPDATE authorization_events SET actor_id = NULL WHERE entity = 'users'"), blockedSQL)
  await assert.rejects(payload.db.pool.query('SELECT illapa_global_capabilities_before_separation($1)', [delegate.id]), blockedSQL)

  // Seed evidence from before the forward migration. Only the owner fixture
  // connection writes historical evidence. All decisions below use illapa_app.
  assert.ok(process.env.CMS_TEST_OWNER_DATABASE_URL)
  const legacyAccount = await account('legacy-delegated')
  const legacyToken = await login(legacyAccount.email)
  const legacyGrant = await payload.create({ collection: 'site-memberships', user: delegate, overrideAccess: false,
    data: { site: en.id, user: legacyAccount.id, role: 'editor' } })
  const legacyAccess = () => request('/api/editorial/active-site', legacyToken, 'POST', { siteId: en.siteId })
  assert.equal((await legacyAccess()).status, 200)
  const fixture = fixtureOwnerPool(payload)
  try {
    await fixture.query(`INSERT INTO authorization_events (actor_id, entity, operation, before_data, after_data)
      VALUES ($1, 'users', 'UPDATE', jsonb_build_object('id', $2::integer, 'email', $3::text),
        jsonb_build_object('id', $2::integer, 'email', $3::text, 'credentials_changed', true))`,
    [delegate.id, legacyAccount.id, legacyAccount.email])
  } finally {
    await fixture.end()
  }
  assert.equal((await legacyAccess()).status, 403)
  await assert.rejects(call(legacyAccount, 'pages', { action: 'create', siteId: en.siteId,
    content: content('Cuenta heredada', 'cuenta-heredada') }), forbidden)
  await payload.delete({ collection: 'site-memberships', user: delegate, overrideAccess: false, id: legacyGrant.id })
  await assert.rejects(payload.create({ collection: 'site-memberships', user: delegate, overrideAccess: false,
    data: { site: en.id, user: legacyAccount.id, role: 'editor' } }), forbidden)
  await assert.rejects(payload.create({ collection: 'global-grants', user: admin, overrideAccess: false,
    data: { user: legacyAccount.id, role: directory.id } }), forbidden)
  await assert.rejects(payload.create({ collection: 'policy-delegations', user: admin, overrideAccess: false,
    data: { siteKey: en.siteId, user: legacyAccount.id, decision: 'grant' } }), forbidden)
  await assert.rejects(payload.update({ collection: 'users', user: admin, overrideAccess: false,
    id: legacyAccount.id, data: { role: 'administrator' } }), forbidden)
  await assert.rejects(asActor(delegate.id, sql`INSERT INTO site_memberships (user_id, site_id, role)
    VALUES (${legacyAccount.id}, ${en.id}, 'editor')`), deniedSQL(/asignar autoridad/))
  await assert.rejects(asActor(admin.id, sql`INSERT INTO global_grants (user_id, role_id)
    VALUES (${legacyAccount.id}, ${directory.id})`), deniedSQL(/asignar autoridad/))
  await assert.rejects(asActor(admin.id, sql`UPDATE users SET role = 'administrator' WHERE id = ${legacyAccount.id}`),
    deniedSQL(/asignar autoridad/))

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

  const adminChangedAccount = await account('admin-email-change')
  const oldToken = await login(adminChangedAccount.email)
  assert.equal((await request('/api/users/forgot-password', undefined, 'POST', { email: adminChangedAccount.email })).status, 200)
  await changeAccount(admin, adminChangedAccount.id, { email: realm + '-new-verified-mailbox@example.test' })
  const { rows: [changed] } = await payload.db.pool.query(`SELECT reset_password_token,
    EXISTS (SELECT 1 FROM users_sessions WHERE _parent_id = u.id) AS session FROM users u WHERE u.id = $1`, [adminChangedAccount.id])
  assert.equal(changed.reset_password_token, null)
  assert.equal(changed.session, false)
  const oldSession = await request('/api/users/me', oldToken)
  assert.equal((await oldSession.json()).user, null)

  const forgot = await request('/api/users/forgot-password', undefined, 'POST', { email: editor.email })
  assert.equal(forgot.status, 200)
  const recovery = (await payload.db.pool.query<{ token: string }>('SELECT reset_password_token AS token FROM users WHERE id = $1', [editor.id])).rows[0]?.token
  assert.ok(recovery)
  const reset = await request('/api/users/reset-password', undefined, 'POST', { token: recovery, password: randomUUID() })
  assert.equal(reset.status, 200)
  const recoveryAudit = (await accountEvents(editor.id)).rows.at(-1)
  assert.equal(recoveryAudit?.after_data.credentials_changed, true)
  assert.equal(recoveryAudit?.actor_id, editor.id)

  // HU-05 (RF-16): publicación directa con el preset Editor real. Reproduce el
  // runbook docs/runbooks/EDITOR_DIRECT_PUBLICATION.md: un administrador que no
  // tiene el rol añade la capacidad al preset y crea una revisión de política de
  // Páginas en cada sitio. Sitios propios: los del realm ya tienen políticas.
  const directCapability = 'pages.publish.direct'
  const [directEn, directEs, directPt, directBare] = await Promise.all([...markets, 'sin-politica'].map((suffix, at) => payload.create({
    collection: 'sites', user: admin, overrideAccess: false,
    data: { siteId: `${realm}-hu05-${suffix}`, name: `HU-05 ${suffix} ${realm}`, primaryLocale: markets[at] ?? 'en', market: 'global', status: 'active' },
  })))
  const directSites = [directEn, directEs, directPt]
  const directEditor = await account('hu05-editor')
  const editorPreset = async () => (await payload.db.pool.query<{ id: number; capabilities: string[] }>(
    "SELECT id, capabilities FROM authorization_roles WHERE preset = 'editor'")).rows[0]
  const setEditorPreset = (user: TypedUser, capabilities: string[]) => payload.update({ collection: 'authorization-roles',
    id: preset.id, user, overrideAccess: false, data: { capabilities } })
  const preset = await editorPreset()
  assert.ok(preset)
  // El preset es global. Se guarda tal como estaba (con o sin publicación directa, p. ej. si
  // la base ya la tiene activada) y el `finally` restaura exactamente ese estado.
  const originalCapabilities = [...preset.capabilities]
  const baseCapabilities = originalCapabilities.filter(capability => capability !== directCapability)
  let directFailure: { error: unknown } | undefined
  try {
    // El escenario parte del preset sin la capacidad.
    if (originalCapabilities.includes(directCapability)) await setEditorPreset(admin, baseCapabilities)
    assert.deepEqual((await editorPreset()).capabilities, baseCapabilities)
    for (const site of [...directSites, directBare]) {
      await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { site: site.id, user: directEditor.id, role: 'editor' } })
    }
    // La cuenta solo tiene el preset Editor: ni otros roles ni concesiones globales.
    assert.deepEqual((await payload.db.pool.query('SELECT DISTINCT authorization_role_id AS role FROM site_memberships WHERE user_id = $1', [directEditor.id])).rows, [{ role: preset.id }])
    assert.equal((await payload.db.pool.query('SELECT 1 FROM global_grants WHERE user_id = $1', [directEditor.id])).rowCount, 0)
    const directToken = await login(directEditor.email)
    const directPage = (site: { siteId: string }, slug: string) => call(directEditor, 'pages', { action: 'create', siteId: site.siteId, content: content('HU-05 ' + slug, slug) })
    const publishDirectly = async (doc: { id: string; version: string }) =>
      (await request('/api/pages/editorial', directToken, 'POST', action('publish-direct', doc))).status
    const pagesPolicy = (site: { siteId: string }, revision: number, data: object) => payload.create({ collection: 'editorial-policies',
      user: admin, overrideAccess: false, data: { siteKey: site.siteId, model: 'pages', revision, reviewers: 1, ...data } })
    const roleEvents = async () => (await payload.db.pool.query<{ id: string; actor_id: number; operation: string; before: string[]; after: string[] }>(
      `SELECT id::text, actor_id, operation, before_data->'capabilities' AS before, after_data->'capabilities' AS after FROM authorization_events
        WHERE entity = 'authorization_roles' AND after_data->>'id' = $1 ORDER BY id`, [String(preset.id)])).rows

    // Antes de activar: ni la capacidad ni la política. Con la política sola tampoco.
    const firstDirect = await directPage(directEn, 'directa-en')
    assert.equal(await publishDirectly(firstDirect), 403)
    const enPolicy = await pagesPolicy(directEn, 1, { allowDirect: true, directProfiles: [] })
    assert.equal(enPolicy.actor, admin.id, 'la política registra a quien la creó')
    assert.equal(await publishDirectly(firstDirect), 403, 'la política sin la capacidad del rol no basta')

    // El editor no puede ampliar su propio rol; lo hace un administrador que no lo tiene.
    await assert.rejects(setEditorPreset(directEditor, [...baseCapabilities, directCapability]), forbidden)
    const roleEventsBefore = (await roleEvents()).length
    await setEditorPreset(admin, [...baseCapabilities, directCapability])
    const [granted, ...extraRoleEvents] = (await roleEvents()).slice(roleEventsBefore)
    assert.deepEqual(extraRoleEvents, [])
    assert.deepEqual({ ...granted, id: undefined }, { id: undefined, actor_id: admin.id, operation: 'UPDATE',
      before: baseCapabilities, after: [...baseCapabilities, directCapability] })
    const shownRoleChange = (await readAccessAudit(await createLocalReq({ user: admin }, payload), null, null, false)).events.find(event => event.id === granted.id)
    assert.ok(shownRoleChange, 'el cambio del rol aparece en la Auditoría de accesos')
    assert.equal(shownRoleChange.actor_email, admin.email)
    assert.equal(shownRoleChange.role_name, 'Editor')

    // Con la capacidad, cada sitio sigue necesitando su política. La revisión nueva
    // sustituye a la vigente: conserva sus aprobaciones y su publicador independiente.
    await pagesPolicy(directEs, 1, { reviewers: 2, independentPublisher: true })
    const policies = new Map<number, number>([[directEn.id, enPolicy.id]])
    const directPages = new Map<number, { id: string; version: string }>([[directEn.id, firstDirect]])
    for (const site of [directEs, directPt]) {
      const page = await directPage(site, 'directa-' + site.primaryLocale)
      assert.equal(await publishDirectly(page), 403, site.siteId + ': sin política directa')
      const current = (await payload.find({ collection: 'editorial-policies', user: admin, overrideAccess: false, depth: 0, limit: 1, sort: '-revision',
        where: { and: [{ siteKey: { equals: site.siteId } }, { model: { equals: 'pages' } }, { profile: { exists: false } }] } })).docs[0]
      const policy = await pagesPolicy(site, (current?.revision ?? 0) + 1, { reviewers: current?.reviewers ?? 1,
        independentPublisher: current?.independentPublisher ?? false, allowDirect: true, directProfiles: [] })
      assert.equal(policy.actor, admin.id)
      policies.set(site.id, policy.id)
      directPages.set(site.id, page)
    }
    const { rows: [kept] } = await payload.db.pool.query(`SELECT revision::integer AS revision, reviewers::integer AS reviewers, independent_publisher, allow_direct
      FROM editorial_policies WHERE site_key = $1 AND model = 'pages' AND profile IS NULL ORDER BY revision DESC LIMIT 1`, [directEs.siteId])
    assert.deepEqual(kept, { revision: 2, reviewers: 2, independent_publisher: true, allow_direct: true })

    // El editor publica directamente en los tres sitios; queda quién, cuándo, qué versión y en qué modo.
    for (const site of directSites) {
      const page = directPages.get(site.id)!
      const startedAt = Date.now()
      assert.equal(await publishDirectly(page), 200, site.siteId)
      const { rows: decisions } = await payload.db.pool.query(`SELECT actor_id, version_id, publication_mode, policy_id, occurred_at FROM editorial_events
        WHERE collection = 'pages' AND document_id = $1 AND action = 'publish'`, [page.id])
      assert.equal(decisions.length, 1)
      const { occurred_at: decidedAt, ...decision } = decisions[0]
      assert.deepEqual(decision, { actor_id: directEditor.id, version_id: page.version, publication_mode: 'direct', policy_id: policies.get(site.id) })
      assert.ok(Math.abs(new Date(decidedAt).getTime() - startedAt) < 60_000)
      const { rows: routes } = await payload.db.pool.query(`SELECT site_id, actor_id, reviewer_id, version_id, publication_mode, content_hash FROM route_events
        WHERE collection = 'pages' AND document_id = $1`, [page.id])
      assert.equal(routes.length, 1)
      assert.match(routes[0].content_hash, /^[a-f0-9]{64}$/)
      assert.deepEqual(routes[0], { site_id: site.id, actor_id: directEditor.id, reviewer_id: null, version_id: page.version,
        publication_mode: 'direct', content_hash: routes[0].content_hash })
      // El historial de la página lo muestra con el correo de quien publicó (RF-17).
      const shown = await request(`/api/editorial/workspace?siteId=${site.siteId}&collection=pages&id=${page.id}`, directToken)
      assert.equal(shown.status, 200)
      const { history } = await shown.json() as { history: Record<string, unknown>[] }
      assert.deepEqual(history.map(event => [event.action, event.publication_mode, event.actor_id, event.actor_email, event.version_id]), [
        ['publish', 'direct', directEditor.id, directEditor.email, page.version],
        ['create', null, directEditor.id, directEditor.email, page.version],
      ])
      assert.equal(new Date(String(history[0].occurred_at)).getTime(), new Date(decidedAt).getTime())
    }

    // Otro sitio, con el mismo rol y sin política directa, sigue en 403.
    const barePage = await directPage(directBare, 'sin-politica')
    assert.equal(await publishDirectly(barePage), 403)
    assert.equal((await payload.db.pool.query("SELECT 1 FROM editorial_events WHERE collection = 'pages' AND document_id = $1 AND action = 'publish'", [barePage.id])).rowCount, 0)

    // Reversión: una revisión con allowDirect=false cierra ese sitio; quitar la
    // capacidad del preset cierra todos. La evidencia ya registrada se conserva.
    const secondEn = await call(directEditor, 'pages', { ...action('edit', firstDirect), content: { summary: 'Segunda versión' } })
    await pagesPolicy(directEn, 2, { allowDirect: false })
    assert.equal(await publishDirectly(secondEn), 403)
    const secondPt = await call(directEditor, 'pages', { ...action('edit', directPages.get(directPt.id)!), content: { summary: 'Segunda versión' } })
    await setEditorPreset(admin, baseCapabilities)
    assert.equal(await publishDirectly(secondPt), 403)
    const revoked = (await roleEvents()).at(-1)
    assert.deepEqual({ actor_id: revoked?.actor_id, before: revoked?.before, after: revoked?.after },
      { actor_id: admin.id, before: [...baseCapabilities, directCapability], after: baseCapabilities })
    assert.deepEqual((await editorPreset()).capabilities, baseCapabilities)
    assert.equal((await payload.db.pool.query("SELECT 1 FROM editorial_events WHERE collection = 'pages' AND document_id = ANY($1::text[]) AND publication_mode = 'direct'",
      [[...directPages.values()].map(page => page.id)])).rowCount, 3)
  } catch (error) {
    directFailure = { error }
    throw error
  } finally {
    // Pase lo que pase, el preset vuelve a como estaba. Si la restauración falla después de
    // un fallo de la prueba, se registra aparte para no tapar el error original.
    try {
      const current = (await editorPreset()).capabilities
      if (JSON.stringify(current) !== JSON.stringify(originalCapabilities)) await setEditorPreset(admin, originalCapabilities)
      assert.deepEqual((await editorPreset()).capabilities, originalCapabilities)
    } catch (restoreError) {
      if (!directFailure) throw restoreError
      console.error('HU-05: no se pudo restaurar el preset Editor (capacidades originales: ' + JSON.stringify(originalCapabilities) + ')', restoreError)
    }
  }
  console.log('HU-05: el preset Editor publica directamente en EN, ES y PT con política por sitio; 403 sin política o sin capacidad; rol y políticas con actor; reversión verificada')

  // Escenario F: comparar la consulta del panel con el cálculo de PostgreSQL
  // y los controles de entrada vigentes en REST y Local API.
  const accountWithTwoSites = await account('two-sites')
  const noAuthority = await account('no-authority')
  const siteReview = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: accountWithTwoSites.id, site: es.id, role: 'reviewer' } })
  const sitePublish = await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false,
    data: { user: accountWithTwoSites.id, site: en.id, role: 'publisher' } })
  const templateReview = await payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: realm + ' revisión global', scope: 'global', capabilities: ['templates.review'] } })
  const templateGrant = await payload.create({ collection: 'global-grants', user: admin, overrideAccess: false,
    data: { user: accountWithTwoSites.id, role: templateReview.id } })
  const auditReq = await createLocalReq({ user: admin }, payload)
  const delegatedAuditReq = await createLocalReq({ user: delegate }, payload)
  const twoSiteReq = await createLocalReq({ user: accountWithTwoSites }, payload)
  const anonymousReq = await createLocalReq({}, payload)
  const noAuthorityReq = await createLocalReq({ user: noAuthority }, payload)
  const permissions = (user: TypedUser, siteId: string) => readEffectivePermissions(auditReq, user.email, siteId)
  const esPermissions = await permissions(accountWithTwoSites, es.siteId)
  const enPermissions = await permissions(accountWithTwoSites, en.siteId)
  assert.deepEqual(esPermissions?.global_permissions, [{ capability: 'templates.review',
    sources: [{ kind: 'grant', id: templateGrant.id, name: templateReview.name }] }])
  assert.ok(esPermissions?.site_permissions.some(permission => permission.capability === 'pages.approve' &&
    permission.sources.some(source => source.kind === 'membership' && source.id === siteReview.id)))
  assert.ok(!esPermissions?.site_permissions.some(permission => permission.capability === 'pages.publish'))
  assert.ok(enPermissions?.site_permissions.some(permission => permission.capability === 'pages.publish' &&
    permission.sources.some(source => source.kind === 'membership' && source.id === sitePublish.id)))
  assert.ok(!enPermissions?.site_permissions.some(permission => permission.capability === 'pages.approve'))
  assert.deepEqual((await permissions(noAuthority, es.siteId))?.global_permissions, [])
  assert.deepEqual((await permissions(noAuthority, es.siteId))?.site_permissions, [])
  assert.deepEqual((await permissions(reviewer, en.siteId))?.site_permissions, [])
  assert.deepEqual((await permissions(reviewer, es.siteId))?.global_permissions, [])
  assert.deepEqual((await permissions(participant, es.siteId))?.site_permissions, []) // revoked above
  assert.ok((await permissions(admin, es.siteId))?.site_permissions.every(permission =>
    permission.sources.some(source => source.kind === 'administrator')))
  assert.ok((await permissions(admin, es.siteId))?.global_permissions.length)
  await requireGlobalCapability(twoSiteReq, 'templates.review')
  await assert.rejects(requireGlobalCapability(twoSiteReq, 'templates.publish'), forbidden)
  await assert.rejects(requireGlobalCapability(twoSiteReq, 'templates.manage'), forbidden)

  const authenticated = await login(accountWithTwoSites.email)
  for (const site of [es, en]) assert.equal((await request('/api/editorial/workspace?siteId=' + site.siteId, authenticated)).status, 200)
  assert.equal((await request('/api/editorial/workspace?siteId=' + pt.siteId, authenticated)).status, 403)
  for (const forbiddenToken of [authenticated, undefined]) {
    const response = await request('/api/global-grants', forbiddenToken)
    assert.ok([401, 403].includes(response.status))
  }
  for (const disallowed of [twoSiteReq, noAuthorityReq]) {
    assert.equal(await readEffectivePermissions(disallowed, admin.email, es.siteId), undefined)
    assert.deepEqual((await readAccessAudit(disallowed, null, null, false)).events, [])
  }
  await assert.rejects(readEffectivePermissions(anonymousReq, admin.email, es.siteId), forbidden)
  await assert.rejects(readAccessAudit(anonymousReq, null, null, false), forbidden)

  const targetAudit = await readAccessAudit(delegatedAuditReq, accountWithTwoSites.id, null, false)
  assert.equal(targetAudit.events.length, 4)
  assert.ok(targetAudit.events.every(event => event.actor_email === admin.email && event.target_email === accountWithTwoSites.email))
  assert.ok(targetAudit.events.some(event => event.record_id === String(siteReview.id) && event.site_name === es.name && event.role_name === 'Revisor'))
  assert.ok(targetAudit.events.some(event => event.record_id === String(templateGrant.id) && event.role_name === templateReview.name && event.entity === 'global_grants'))
  const firstPage = await readAccessAudit(auditReq, null, null, false)
  assert.equal(firstPage.events.length, auditPageSize)
  assert.equal(firstPage.older, true)
  const secondPage = await readAccessAudit(auditReq, null, firstPage.events.at(-1)!.id, false)
  assert.equal(secondPage.newer, true)
  assert.ok(secondPage.events.every(event => !firstPage.events.some(first => first.id === event.id)))
  const returnPage = await readAccessAudit(auditReq, null, secondPage.events[0].id, true)
  assert.deepEqual(returnPage.events.map(event => event.id), firstPage.events.map(event => event.id))
  await payload.delete({ collection: 'global-grants', id: templateGrant.id, user: admin, overrideAccess: false })
  assert.deepEqual((await permissions(accountWithTwoSites, es.siteId))?.global_permissions, [])
  assert.ok((await readAccessAudit(auditReq, accountWithTwoSites.id, null, false)).events.some(event =>
    event.record_id === String(templateGrant.id) && event.entity === 'global_grants' && event.operation === 'DELETE'))
  const sqlEvidence = await payload.db.pool.query<{ mutable: boolean }>(`SELECT
    has_table_privilege(current_user, 'authorization_events', 'INSERT, UPDATE, DELETE, TRUNCATE') AS mutable`)
  assert.equal(sqlEvidence.rows[0].mutable, false)
  console.log('Escenario F: orígenes y auditoría paginada, revocación y ámbitos de sitio y plantilla verificados')
  console.log('TER-45/44: REST, Local API and PostgreSQL as illapa_app; grants, revocation, both publication modes and password recovery')
} finally {
  await payload.destroy()
}
