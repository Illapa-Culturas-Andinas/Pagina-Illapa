import { parsePublicQuery } from '../src/public/query'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { setTimeout } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import { APIError, createLocalReq, getPayload, type CollectionSlug, type TypedUser } from 'payload'
import config from './editorial.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { fixtureOwnerPool, ownerFixture } from './owner-fixture'
import { editorialCommand } from '../src/editorial/workflow'
import type { Site } from '../src/payload-types'

const payload = await getPayload({ config })
const fixtureOwner = fixtureOwnerPool(payload)
const slug = 'travel-resources' as CollectionSlug
assert.equal(payload.collections[slug].config.custom?.illapaEditorial?.routable, false)
const password = 'ter9-disposable-integration-password'
const rest = process.env.CMS_TEST_REST_URL
assert.ok(rest, 'Real REST server required')
assert.ok(process.env.CMS_TEST_LOG_FILE, 'Real server logs required')
const tokens: string[] = []
const http = (path: string, method = 'GET', token?: string, body?: unknown, signal?: AbortSignal) => fetch(rest + '/api/' + path, {
  signal,
  method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'JWT ' + token } : {}) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})
const denied = async (response: Response) => assert.ok([400, 401, 403, 404, 409].includes(response.status), 'denial expected, got ' + response.status)
const local = async (user: TypedUser | undefined, input: unknown) => editorialCommand(await createLocalReq({ user }, payload), slug, ['title', 'category', 'tag', 'sections'], input)
const remote = async (token: string, input: unknown) => {
  const response = await http('travel-resources/editorial', 'POST', token, input)
  await response.text()
  if (!response.ok) throw new Error('Editorial REST status ' + response.status)
}
const command = (action: string, doc: { id: string; version: string }, extra = {}) => ({ action, id: doc.id, expectedVersion: doc.version, ...extra })

try {
  assert.equal((await payload.count({ collection: 'users' })).totalDocs, 0)
  const initial = await provisionAdministrator(payload, 'editorial-admin@example.test', password)
  const admin = { ...initial, collection: 'users' as const }
  const users = []
  for (const name of ['editor', 'reviewer', 'publisher', 'outsider', 'reviewer2']) {
    const user = await payload.create({ collection: 'users', user: admin, overrideAccess: false, data: { email: `${name}@example.test`, password, role: 'member' } })
    users.push({ ...user, collection: 'users' as const })
    const response = await http('users/login', 'POST', undefined, { email: user.email, password })
    assert.equal(response.status, 200)
    tokens.push((await response.json()).token as string)
  }
  const [editor, reviewer, publisher, outsider, reviewer2] = users
  const sites: Site[] = []
  for (const siteId of ['illapa-en', 'illapa-other']) sites.push(await payload.create({ collection: 'sites', user: admin, overrideAccess: false,
    data: { siteId, name: siteId, primaryLocale: 'en', market: 'global', status: 'draft' } }))
  const grant = (user: typeof editor, role: 'editor' | 'reviewer' | 'publisher', site = sites[0]) => payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: site.id, role } })
  await grant(editor, 'editor'); await grant(editor, 'reviewer')
  const reviewerGrant = await grant(reviewer, 'reviewer')
  await grant(reviewer2, 'reviewer'); const publisherGrant = await grant(publisher, 'publisher')
  await grant(outsider, 'editor', sites[1]); await grant(outsider, 'reviewer', sites[1]); await grant(outsider, 'publisher', sites[1])
  const catalogResponse = await http('editorial/workspace?siteId=illapa-en&collection=travel-resources', 'GET', tokens[0])
  assert.equal(catalogResponse.status, 200)
  const catalog = await catalogResponse.json()
  assert.ok(catalog.models.some((model: { slug: string; label: string }) => model.slug === 'travel-resources' && model.label === 'Recursos de viaje'))
  assert.ok(catalog.fields.some((field: { name: string }) => field.name === 'sections'))
  assert.equal((await http('editorial/workspace?siteId=illapa-en&collection=users', 'GET', tokens[0])).status, 400)
  assert.equal((await http('editorial/workspace?siteId=illapa-en&collection=travel-resources', 'GET', tokens[3])).status, 403)
  await assert.rejects(() => grant(editor, 'editor'), 'unique grant required')
  await assert.rejects(() => payload.create({ collection: 'site-memberships', user: editor, overrideAccess: false, data: { user: editor.id, site: sites[0].id, role: 'publisher' } }))
  await assert.rejects(() => payload.create({ collection: 'site-memberships', user: admin, overrideAccess: true, data: { user: admin.id, site: sites[0].id, role: 'editor' } }))
  await denied(await http('site-memberships', 'POST', tokens[0], { user: editor.id, site: sites[0].id, role: 'publisher' }))
  const create = { action: 'create', siteId: 'illapa-en', content: { title: 'Revision one' } }
  // Instrument only transaction starts, preserving the real adapter and database.
  // No authorization mocks: invalid actors must fail before invoking the adapter.
  const begin = payload.db.beginTransaction
  let opened = 0
  payload.db.beginTransaction = async (...args: Parameters<typeof begin>) => {
    opened++
    return begin.apply(payload.db, args)
  }
  const authenticationDenied = (error: unknown) => error instanceof APIError && error.status === 403
  const blocker = await payload.db.pool.connect()
  try {
    await assert.rejects(() => local({ ...editor, id: 2147483000 }, create), authenticationDenied)
    await assert.rejects(() => local({ ...editor, collection: 'media' } as unknown as TypedUser, create), authenticationDenied)
    await fixtureOwner.query("UPDATE users SET lock_until = CURRENT_TIMESTAMP + interval '1 hour' WHERE id=$1", [editor.id])
    try { await assert.rejects(() => local(editor, create), authenticationDenied) }
    finally { await fixtureOwner.query('UPDATE users SET lock_until=NULL WHERE id=$1', [editor.id]) }
    await blocker.query('BEGIN')
    await blocker.query('UPDATE illapa_authority_guard SET revision = revision + 1 WHERE id=1')
    await assert.rejects(() => Promise.race([
      local(undefined, create),
      setTimeout(2000, undefined, { ref: false }).then(() => { throw new Error('Anonymous Local API waited for authority lock') }),
    ]), authenticationDenied)
    await assert.rejects(() => local(undefined, null), authenticationDenied)
    for (const body of [create, null, { ...create, siteId: 'missing-site' }]) {
      const response = await http('travel-resources/editorial', 'POST', undefined, body, AbortSignal.timeout(2000))
      assert.equal(response.status, 403)
      assert.deepEqual(await response.json(), { errors: [{ message: 'Authentication required' }] })
    }
    assert.equal(opened, 0, 'rejected actors must not open Payload transactions')
    const waiting = await blocker.query<{ count: string }>(`SELECT count(*) FROM pg_stat_activity
      WHERE datname=current_database() AND wait_event_type='Lock'
      AND query LIKE 'UPDATE illapa_authority_guard SET revision%' AND pid <> pg_backend_pid()`)
    assert.equal(Number(waiting.rows[0].count), 0, 'anonymous REST requests must not queue on the authority guard')
  } finally {
    await blocker.query('ROLLBACK'); blocker.release()
    payload.db.beginTransaction = begin
  }
  assert.equal((await payload.db.pool.query('SELECT count(*) FROM editorial_resources')).rows[0].count, '0')
  console.log('TER-9 review P1: anonymous/invalid actors open zero transactions; anonymous REST/Local API reject while authority is locked')
  for (const token of [undefined, tokens[3], tokens[1]]) {
    const existing = await http('travel-resources/editorial', 'POST', token, create)
    const missing = await http('travel-resources/editorial', 'POST', token, { ...create, siteId: 'missing-site' })
    assert.equal(existing.status, 403); assert.equal(missing.status, 403)
    assert.deepEqual(await existing.json(), await missing.json(), 'site existence must not change the external error')
    const existingSite = await http(`sites/${sites[0].id}`, 'GET', token)
    const missingSite = await http('sites/2147483000', 'GET', token)
    assert.equal(existingSite.status, 403); assert.equal(missingSite.status, 403)
    assert.deepEqual(await existingSite.json(), await missingSite.json())
  }
  console.log('TER-9 review P2: existing inaccessible and nonexistent Sites have identical REST status and body')
  await assert.rejects(() => local(outsider, create))
  const response = await http('travel-resources/editorial', 'POST', tokens[0], create)
  assert.equal(response.status, 200, await response.text())
  // Read again via Local API after REST creation; immutable server ledger supplies IDs.
  const ledger = await payload.db.pool.query<{ document_id: string; version_id: string }>('SELECT document_id, version_id FROM editorial_resources WHERE site_id = $1', [sites[0].id])
  let doc = { id: ledger.rows[0].document_id, version: ledger.rows[0].version_id }
  for (const target of ['categories', 'tags'] as const) {
    const other = await http(target + '/editorial', 'POST', tokens[3], { ...create, siteId: 'illapa-other' })
    assert.equal(other.ok, true)
    const { id } = await other.json()
    await denied(await http('travel-resources/editorial', 'POST', tokens[0], { ...create, content: { ...create.content, [target === 'tags' ? 'tag' : 'category']: Number(id) } }))
  }
  await denied(await http('travel-resources/editorial', 'POST', tokens[0], { ...create, content: { ...create.content, sections: [{ blockType: 'unknown' }] } }))
  const native = await payload.findVersions({ collection: slug, where: { parent: { equals: doc.id } }, overrideAccess: true })
  assert.equal(String(native.docs[0].id), doc.version, 'approval identity must be native version ID')
  for (const user of [undefined, outsider]) {
    if (!user) await assert.rejects(() => payload.find({ collection: slug, user, overrideAccess: false, draft: true }))
    else assert.equal((await payload.find({ collection: slug, user, overrideAccess: false, draft: true })).totalDocs, 0)
    await assert.rejects(() => payload.findByID({ collection: slug, id: doc.id, user, overrideAccess: false, draft: true }))
  }
  for (const token of [undefined, tokens[3]]) await denied(await http(`travel-resources/${doc.id}?draft=true`, 'GET', token))
  assert.equal((await http(`travel-resources/${doc.id}?draft=true`, 'GET', tokens[0])).status, 200)
  assert.equal(String((await payload.findByID({ collection: slug, id: doc.id, user: admin, overrideAccess: false, draft: true })).id), doc.id)
  for (const overrideAccess of [false, true]) {
    await assert.rejects(() => payload.update({ collection: slug, id: doc.id, user: editor, overrideAccess, data: { _status: 'published' } as never }))
    await assert.rejects(() => payload.restoreVersion({ collection: slug, id: doc.version, user: editor, overrideAccess }))
    await assert.rejects(() => payload.delete({ collection: slug, id: doc.id, user: editor, overrideAccess }))
    await assert.rejects(() => payload.create({ collection: slug, user: editor, overrideAccess, data: { title: 'Bypass', site: sites[0].id } as never }))
  }
  await denied(await http(`travel-resources/${doc.id}`, 'PATCH', tokens[0], { _status: 'published' }))
  await denied(await http(`travel-resources/versions/${doc.version}`, 'POST', tokens[0]))
  await assert.rejects(() => local(editor, { ...command('edit', doc), content: { title: 'Moved', site: sites[1].id } }))
  await assert.rejects(() => local(editor, { ...command('submit', doc), state: 'approved' }))
  await assert.rejects(() => local(editor, { ...command('submit', doc), action: ['approve'] }))
  await denied(await http('travel-resources/editorial', 'POST', tokens[0], { ...command('submit', doc), action: ['approve'] }))
  await assert.rejects(() => local(publisher, command('publish', doc)))
  await local(editor, command('submit', doc))
  await assert.rejects(() => local(editor, command('approve', doc)))
  await assert.rejects(() => local(outsider, command('approve', doc)))
  await denied(await http('travel-resources/editorial', 'POST', tokens[0], command('approve', doc)))
  await denied(await http('travel-resources/editorial', 'POST', tokens[3], command('approve', doc)))
  const reviews = await Promise.allSettled([remote(tokens[1], command('approve', doc)), local(reviewer2, command('reject', doc))])
  assert.equal(reviews.filter(result => result.status === 'fulfilled').length, 1)
  // Normalize to approved regardless of which independent decision won.
  await local(editor, command('return', doc)); await local(editor, command('submit', doc)); await local(reviewer, command('approve', doc))
  // A draft SITE may prepare and approve content, but may not publish it.
  const lifecycleDenied = (error: unknown) => error instanceof APIError && error.status === 409 && error.message === 'Site lifecycle does not allow this editorial action'
  await assert.rejects(() => local(publisher, command('publish', doc)), lifecycleDenied)
  const draftPublish = await http('travel-resources/editorial', 'POST', tokens[2], command('publish', doc))
  assert.equal(draftPublish.status, 409)
  assert.deepEqual(await draftPublish.json(), { errors: [{ message: 'Site lifecycle does not allow this editorial action' }] })
  await payload.update({ collection: 'sites', id: sites[0].id, user: admin, overrideAccess: false, data: { status: 'active' } })
  const old = doc
  doc = await local(editor, command('edit', doc, { content: { title: 'Revision two' } }))
  assert.notEqual(doc.version, old.version)
  const preserved = await payload.findVersionByID({ collection: slug, id: old.version, overrideAccess: true, depth: 0 })
  assert.equal(Reflect.get(preserved.version, 'title'), 'Revision one', 'reviewed native content remains unchanged after editing')
  await assert.rejects(() => local(publisher, command('publish', old)))
  await assert.rejects(() => local(publisher, command('publish', doc)))
  await local(editor, command('submit', doc))
  // Editing and reviewing contend on the same transaction lock; neither approves a newer version implicitly.
  const race = await Promise.allSettled([local(editor, command('edit', doc, { content: { title: 'Revision three' } })), local(reviewer, command('approve', doc))])
  const edit = race[0]; assert.equal(edit.status, 'fulfilled')
  if (edit.status === 'fulfilled') doc = edit.value
  await assert.rejects(() => local(publisher, command('publish', doc)))
  await local(editor, command('submit', doc)); await local(reviewer, command('approve', doc))
  // Simulate an adapter regression that changes content without changing its ID.
  await payload.db.pool.query('UPDATE _travel_resources_v SET version_title=$1 WHERE id=$2', ['Tampered', doc.version])
  await assert.rejects(() => local(publisher, command('publish', doc)), 'same native ID with different content must fail')
  await payload.db.pool.query('UPDATE _travel_resources_v SET version_title=$1 WHERE id=$2', ['Revision three', doc.version])
  await assert.rejects(() => local(outsider, command('publish', doc)))
  // Two processes cannot consume the same approval twice.
  const publishes = await Promise.allSettled([local(publisher, command('publish', doc)), remote(tokens[2], command('publish', doc))])
  assert.equal(publishes.filter(result => result.status === 'fulfilled').length, 1)
  const published = await payload.findByID({ collection: slug, id: doc.id, overrideAccess: false, user: editor, draft: false })
  assert.equal(Reflect.get(published, 'title'), 'Revision three')
  assert.equal(Reflect.get(published, '_status'), 'published')
  await denied(await http(`travel-resources/${doc.id}`, 'GET'))
  for (const table of ['route_claims', 'route_events', 'content_links']) {
    const result = await payload.db.pool.query(`SELECT count(*) FROM ${table} WHERE collection=$1 AND document_id=$2`, [slug, doc.id])
    assert.equal(result.rows[0].count, '0', `private extension must not write ${table}`)
  }
  const privateURL = rest + '/public/v1/content?siteId=illapa-en&pathname=%2Fprivate-resource%2F'
  assert.deepEqual(parsePublicQuery(privateURL, process.env.PUBLIC_READ_SITE_IDS ?? ''), {
    siteId: 'illapa-en', pathname: '/private-resource/',
  })
  assert.equal((await payload.findByID({ collection: 'sites', id: sites[0].id })).status, 'active')
  const privateRead = await fetch(privateURL)
  assert.equal(privateRead.status, 404, 'published private extension has no public projection')
  assert.match(privateRead.headers.get('cache-control') ?? '', /no-store/)
  assert.equal(privateRead.headers.get('x-robots-tag'), 'noindex, nofollow')
  assert.deepEqual(await privateRead.json(), { error: { code: 'NOT_FOUND', message: 'Content unavailable' } })
  doc = await local(editor, command('edit', doc, { content: { title: 'Revision four' } }))
  await local(editor, command('submit', doc))
  await local(reviewer, command('approve', doc))
  await payload.delete({ collection: 'site-memberships', id: reviewerGrant.id, user: admin, overrideAccess: false })
  await assert.rejects(() => local(publisher, command('publish', doc)), 'reviewer revocation invalidates unconsumed approval')
  await local(editor, command('return', doc)); await local(editor, command('submit', doc))
  await assert.rejects(() => local(reviewer, command('approve', doc)))
  await denied(await http('travel-resources/editorial', 'POST', tokens[1], command('approve', doc)))
  await local(reviewer2, command('approve', doc))
  // Hold the actual authority guard, revoke, and queue a publish behind it.
  const client = await fixtureOwner.connect()
  try {
    await client.query('BEGIN')
    const { rows: [writer] } = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    await client.query('UPDATE illapa_authority_guard SET revision = revision + 1 WHERE id=1')
    await client.query("SELECT set_config('illapa.actor', $1, true)", [String(admin.id)])
    await client.query('DELETE FROM site_memberships WHERE id=$1', [publisherGrant.id])
    const pending = local(publisher, command('publish', doc))
    const checked = assert.rejects(() => pending)
    let queued = false
    for (let attempt = 0; attempt < 200 && !queued; attempt++) {
      const waiting = await payload.db.pool.query<{ queued: boolean }>(`SELECT EXISTS (SELECT 1 FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND query LIKE 'UPDATE illapa_authority_guard SET revision%'
        AND $1 = ANY(pg_blocking_pids(pid))) AS queued`, [writer.pid])
      queued = waiting.rows[0].queued
      if (!queued) await setTimeout(10)
    }
    assert.ok(queued, 'publish must actually wait behind the uncommitted revocation')
    await client.query('COMMIT')
    await checked
  } finally { await client.query('ROLLBACK'); client.release() }
  await denied(await http('travel-resources/editorial', 'POST', tokens[2], command('publish', doc)))
  const competingEdits = await Promise.allSettled([
    local(editor, command('edit', doc, { content: { title: 'Competing local edit' } })),
    remote(tokens[0], command('edit', doc, { content: { title: 'Competing REST edit' } })),
  ])
  assert.equal(competingEdits.filter(result => result.status === 'fulfilled').length, 1, 'no lost updates between processes')
  const secondSiteGrant = await grant(editor, 'editor', sites[1])
  const secondDoc = await local(editor, { action: 'create', siteId: 'illapa-other', content: { title: 'Second site' } })
  await local(editor, command('submit', secondDoc))
  await assert.rejects(() => local(reviewer2, command('approve', secondDoc)), 'roles cannot transfer across sites')
  await payload.delete({ collection: 'site-memberships', id: secondSiteGrant.id, user: admin, overrideAccess: false })
  await denied(await http(`travel-resources/${secondDoc.id}?draft=true`, 'GET', tokens[0]))
  const hiddenResource = await http('travel-resources/editorial', 'POST', tokens[0], command('submit', secondDoc))
  const absentResource = await http('travel-resources/editorial', 'POST', tokens[0], { action: 'submit', id: '2147483000', expectedVersion: '1' })
  assert.equal(hiddenResource.status, 403); assert.equal(absentResource.status, 403)
  assert.deepEqual(await hiddenResource.json(), await absentResource.json())

  const lifecycleSite = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: {
    siteId: 'illapa-lifecycle', name: 'Lifecycle integration', primaryLocale: 'en', market: 'global', status: 'active',
    domains: [{ hostname: 'lifecycle.example.test', verificationStatus: 'pending' }],
  } })
  await grant(editor, 'editor', lifecycleSite); await grant(reviewer2, 'reviewer', lifecycleSite); await grant(publisher, 'publisher', lifecycleSite)
  const lifecycleCreate = { action: 'create', siteId: lifecycleSite.siteId, content: { title: 'Lifecycle revision' } }
  let lifecycleDoc = await local(editor, lifecycleCreate)
  await local(editor, command('submit', lifecycleDoc)); await local(reviewer2, command('approve', lifecycleDoc))
  const evidence = async () => {
    const result = await payload.db.pool.query(`SELECT version_id, state,
      (SELECT count(*) FROM editorial_events e WHERE e.collection=r.collection AND e.document_id=r.document_id) AS events,
      (SELECT count(*) FROM editorial_revisions v WHERE v.collection=r.collection AND v.document_id=r.document_id) AS revisions
      FROM editorial_resources r WHERE collection=$1 AND document_id=$2`, [slug, lifecycleDoc.id])
    return result.rows[0]
  }
  const frozenEvidence = await evidence()
  await payload.update({ collection: 'sites', id: lifecycleSite.id, user: admin, overrideAccess: false, data: { status: 'archived' } })
  const archivedActions = [
    [editor, tokens[0], lifecycleCreate],
    [editor, tokens[0], command('edit', lifecycleDoc, { content: { title: 'Forbidden change' } })],
    [editor, tokens[0], command('submit', lifecycleDoc)],
    [editor, tokens[0], command('return', lifecycleDoc)],
    [reviewer2, tokens[4], command('approve', lifecycleDoc)],
    [reviewer2, tokens[4], command('reject', lifecycleDoc)],
    [publisher, tokens[2], command('publish', lifecycleDoc)],
  ] as const
  for (const [user, token, input] of archivedActions) {
    await assert.rejects(() => local(user, input), lifecycleDenied)
    const response = await http('travel-resources/editorial', 'POST', token, input)
    assert.equal(response.status, 409)
    assert.deepEqual(await response.json(), { errors: [{ message: 'Site lifecycle does not allow this editorial action' }] })
  }
  assert.deepEqual(await evidence(), frozenEvidence, 'archival denial must preserve revision, state and audit')
  assert.equal(Reflect.get(await payload.findByID({ collection: slug, id: lifecycleDoc.id, user: editor, overrideAccess: false, draft: true }), 'title'), 'Lifecycle revision')
  assert.equal((await http(`travel-resources/${lifecycleDoc.id}?draft=true`, 'GET', tokens[0])).status, 200, 'archived content remains readable to members')
  for (const siteId of [lifecycleSite.siteId, 'missing-site']) {
    const response = await http('travel-resources/editorial', 'POST', tokens[3], { ...create, siteId })
    assert.equal(response.status, 403)
    assert.deepEqual(await response.json(), { errors: [{ message: 'Recurso editorial no disponible.' }] })
  }
  await payload.update({ collection: 'sites', id: lifecycleSite.id, user: admin, overrideAccess: false, data: { status: 'draft' } })
  lifecycleDoc = await local(editor, command('edit', lifecycleDoc, { content: { title: 'Reviewed while site is draft' } }))
  await local(editor, command('submit', lifecycleDoc)); await local(reviewer2, command('reject', lifecycleDoc))
  await local(editor, command('return', lifecycleDoc))
  await remote(tokens[0], command('submit', lifecycleDoc)); await remote(tokens[4], command('approve', lifecycleDoc))
  await assert.rejects(() => local(publisher, command('publish', lifecycleDoc)), lifecycleDenied)
  await payload.update({ collection: 'sites', id: lifecycleSite.id, user: admin, overrideAccess: false, data: { status: 'active' } })
  // An archive already writing the site row must commit before publication can
  // decide its lifecycle gate. Observe the real FOR SHARE wait in PostgreSQL.
  const siteLocker = await payload.db.pool.connect()
  try {
    await siteLocker.query('BEGIN')
    await siteLocker.query("UPDATE sites SET status='archived' WHERE id=$1", [lifecycleSite.id])
    const pending = remote(tokens[2], command('publish', lifecycleDoc))
    const checked = assert.rejects(() => pending, /Editorial REST status 409/)
    let queued = false
    for (let attempt = 0; attempt < 200 && !queued; attempt++) {
      await siteLocker.query('SELECT pg_stat_clear_snapshot()')
      const waiting = await siteLocker.query<{ queued: boolean }>(`SELECT EXISTS (SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND pid <> pg_backend_pid()
          AND pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS queued`)
      queued = waiting.rows[0].queued
      if (!queued) await setTimeout(10)
    }
    assert.ok(queued, 'publication must wait for the concurrent site status update')
    await siteLocker.query('COMMIT')
    await checked
  } finally { await siteLocker.query('ROLLBACK'); siteLocker.release() }
  assert.equal((await evidence()).state, 'approved', 'archival does not consume the approval')
  await payload.update({ collection: 'sites', id: lifecycleSite.id, user: admin, overrideAccess: false, data: { status: 'active' } })
  await remote(tokens[2], command('publish', lifecycleDoc))
  const lifecyclePublished = await payload.findByID({ collection: slug, id: lifecycleDoc.id, user: editor, overrideAccess: false, draft: false })
  assert.equal(Reflect.get(lifecyclePublished, '_status'), 'published')
  assert.equal(Reflect.get(lifecyclePublished, 'title'), 'Reviewed while site is draft')
  const activeSite = await payload.findByID({ collection: 'sites', id: lifecycleSite.id, user: admin, overrideAccess: false })
  assert.equal(activeSite.domains?.[0].verificationStatus, 'pending', 'active never verifies domains')
  await denied(await http(`travel-resources/${lifecycleDoc.id}`, 'GET'))
  // Disposable SQL media fixtures exercise the real PostgreSQL relationship and
  // effective withdrawal view without writing binaries or touching production.
  // TER-34: reviewed media rows are fabricated as the schema owner (ownerFixture).
  const fixtureMedia = async (siteId: number, kind: 'image' | 'document', state: 'draft' | 'published' | 'returned') => {
    const id = Number(await ownerFixture(fixtureOwner, async client => (await client.query(`INSERT INTO media
      (site_id,rights_holder,license,rights_evidence,revision,state,author_id,manifest)
      VALUES ($1,'Fixture','Test only','Generated fixture',$2,$3,$4,$5::jsonb) RETURNING id`,
    [siteId, randomUUID(), state, editor.id, JSON.stringify(kind === 'image' ? { original: 'fixture' } : { document: 'fixture' })])).rows[0].id))
    await fixtureOwner.query("INSERT INTO media_locales (_parent_id,_locale,title,alt) VALUES ($1,'en',$2,'Fixture alt')",
      [id, state === 'published' && kind === 'image' ? 'Workspace image' : `Fixture ${state} ${kind} ${id}`])
    return id
  }
  const pendingImage = await fixtureMedia(lifecycleSite.id, 'image', 'draft')
  const returnedImage = await fixtureMedia(lifecycleSite.id, 'image', 'returned')
  const foreignImage = await fixtureMedia(sites[1].id, 'image', 'published')
  const pdf = await fixtureMedia(lifecycleSite.id, 'document', 'published')
  const imageBlock = (image: number) => ({ blockType: 'governed-image', heading: 'Fixture image', image })
  const mediaCreate = (image: number) => ({ action: 'create', siteId: lifecycleSite.siteId,
    content: { title: 'Governed image', sections: [imageBlock(image)] } })
  await assert.rejects(() => local(editor, mediaCreate(foreignImage)), 'cross-site media must fail')
  await assert.rejects(() => local(editor, mediaCreate(returnedImage)), 'returned media cannot be newly associated')
  await denied(await http('travel-resources/editorial', 'POST', tokens[0], mediaCreate(foreignImage)))
  await assert.rejects(() => local(editor, mediaCreate(pdf)), 'PDF cannot fill an image block')
  let mediaDoc = await local(editor, mediaCreate(pendingImage))
  await assert.rejects(() => local(editor, command('submit', mediaDoc)), 'pending media cannot enter review')
  await denied(await http('travel-resources/editorial', 'POST', tokens[0], command('submit', mediaDoc)))
  await ownerFixture(fixtureOwner, client => client.query("UPDATE media SET state='published' WHERE id=$1", [pendingImage]))
  await remote(tokens[0], command('submit', mediaDoc))
  await local(reviewer2, command('approve', mediaDoc))
  await ownerFixture(fixtureOwner, client => client.query('INSERT INTO media_withdrawals (media_id,actor_id,reason) VALUES ($1,$2,$3)',
    [pendingImage, publisher.id, 'Fixture rights withdrawn after approval']))
  await assert.rejects(() => local(publisher, command('publish', mediaDoc)), 'withdrawn media must invalidate approval')
  await denied(await http('travel-resources/editorial', 'POST', tokens[2], command('publish', mediaDoc)))
  const currentImage = await fixtureMedia(lifecycleSite.id, 'image', 'published')
  mediaDoc = await local(editor, mediaCreate(currentImage))
  await remote(tokens[0], command('submit', mediaDoc))
  await local(reviewer2, command('approve', mediaDoc))
  await remote(tokens[2], command('publish', mediaDoc))
  const publishedMediaDoc = await payload.findByID({ collection: slug, id: mediaDoc.id, user: editor, overrideAccess: false, depth: 0 })
  assert.equal(Reflect.get(publishedMediaDoc, 'sections')?.[0]?.image, currentImage)
  await assert.rejects(() => payload.update({ collection: slug, id: mediaDoc.id, user: editor, overrideAccess: true,
    data: { sections: [imageBlock(foreignImage)] } as never }), 'direct Local API write remains blocked')
  await denied(await http(`travel-resources/${mediaDoc.id}`, 'PATCH', tokens[0], { sections: [imageBlock(foreignImage)] }))
  await assert.rejects(() => payload.db.pool.query(`INSERT INTO travel_resources_blocks_governed_image
    (_order,_parent_id,_path,id,heading,image_id) VALUES (0,$1,'sections',$2,'Missing',2147483000)`,
    [mediaDoc.id, randomUUID()]), 'PostgreSQL must enforce the media relationship FK')
  console.log('Governed media: same-site image block, current state, withdrawn approval, REST/Local bypass and FK passed')
  console.log('TER-9 review lifecycle: draft reviews without publication; archived read-only; active private publication; concurrent archive blocks publication')
  await assert.rejects(() => payload.db.pool.query('UPDATE editorial_events SET actor_id=0'))
  await assert.rejects(() => payload.db.pool.query('DELETE FROM editorial_revisions'))
  const audit = await payload.db.pool.query('SELECT * FROM editorial_events ORDER BY id')
  assert.ok(audit.rows.some(row => row.action === 'approve') && audit.rows.some(row => row.action === 'publish'))
  assert.ok(audit.rows.every(row => row.occurred_at instanceof Date))
  const memberAudit = await payload.db.pool.query('SELECT * FROM membership_events')
  assert.ok(memberAudit.rows.some(row => row.operation === 'DELETE'))
  // No GraphQL route or job task exists to bypass the same guards.
  assert.equal((await http('graphql', 'POST', tokens[0], { query: '{ __typename }' })).status, 404)
  assert.equal((await http('payload-jobs/run', 'POST', tokens[0])).status, 404)
  const logs = await readFile(process.env.CMS_TEST_LOG_FILE!, 'utf8')
  const credentials = await payload.db.pool.query<{ email: string; salt: string; hash: string }>('SELECT email, salt, hash FROM users')
  for (const value of [password, ...tokens, ...credentials.rows.flatMap(row => [row.email, row.salt, row.hash])]) assert.ok(!logs.includes(value), 'Secret in server logs')
  console.log('TER-9: PostgreSQL 17, native versions, REST/Local API, role isolation, immutable audit, stale approval, concurrent review/edit/publish and queued revocation passed')
} finally {
  if (fixtureOwner !== payload.db.pool) await fixtureOwner.end()
  await payload.destroy()
}
