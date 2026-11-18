import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { setTimeout } from 'node:timers/promises'
import { createLocalReq, getPayload, type CollectionSlug, type TypedUser } from 'payload'
import config from './editorial.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { editorialCommand } from '../src/editorial/workflow'
import type { Site } from '../src/payload-types'

const payload = await getPayload({ config })
const slug = 'editorial-fixture' as CollectionSlug
const password = 'ter9-disposable-integration-password'
const rest = process.env.CMS_TEST_REST_URL
assert.ok(rest, 'Real REST server required')
assert.ok(process.env.CMS_TEST_LOG_FILE, 'Real server logs required')
const tokens: string[] = []
const http = (path: string, method = 'GET', token?: string, body?: unknown) => fetch(rest + '/api/' + path, {
  method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'JWT ' + token } : {}) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})
const denied = async (response: Response) => assert.ok([400, 401, 403, 404, 409].includes(response.status), 'denial expected, got ' + response.status)
const local = async (user: TypedUser | undefined, input: unknown) => editorialCommand(await createLocalReq({ user }, payload), slug, ['title'], input)
const remote = async (token: string, input: unknown) => {
  const response = await http('editorial-fixture/editorial', 'POST', token, input)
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
  await assert.rejects(() => grant(editor, 'editor'), 'unique grant required')
  await assert.rejects(() => payload.create({ collection: 'site-memberships', user: editor, overrideAccess: false, data: { user: editor.id, site: sites[0].id, role: 'publisher' } }))
  await assert.rejects(() => payload.create({ collection: 'site-memberships', user: admin, overrideAccess: true, data: { user: admin.id, site: sites[0].id, role: 'editor' } }))
  await denied(await http('site-memberships', 'POST', tokens[0], { user: editor.id, site: sites[0].id, role: 'publisher' }))
  const create = { action: 'create', siteId: 'illapa-en', content: { title: 'Revision one' } }
  await assert.rejects(() => local(undefined, create))
  await assert.rejects(() => local(outsider, create))
  await assert.rejects(() => local(admin, create), 'global administrator has no implicit editorial role')
  const response = await http('editorial-fixture/editorial', 'POST', tokens[0], create)
  assert.equal(response.status, 200, await response.text())
  // Read again via Local API after REST creation; immutable server ledger supplies IDs.
  const ledger = await payload.db.pool.query<{ document_id: string; version_id: string }>('SELECT document_id, version_id FROM editorial_resources')
  let doc = { id: ledger.rows[0].document_id, version: ledger.rows[0].version_id }
  const native = await payload.findVersions({ collection: slug, where: { parent: { equals: doc.id } }, overrideAccess: true })
  assert.equal(String(native.docs[0].id), doc.version, 'approval identity must be native version ID')
  for (const user of [undefined, outsider]) {
    if (!user) await assert.rejects(() => payload.find({ collection: slug, user, overrideAccess: false, draft: true }))
    else assert.equal((await payload.find({ collection: slug, user, overrideAccess: false, draft: true })).totalDocs, 0)
    await assert.rejects(() => payload.findByID({ collection: slug, id: doc.id, user, overrideAccess: false, draft: true }))
  }
  for (const token of [undefined, tokens[3]]) await denied(await http(`editorial-fixture/${doc.id}?draft=true`, 'GET', token))
  assert.equal((await http(`editorial-fixture/${doc.id}?draft=true`, 'GET', tokens[0])).status, 200)
  for (const overrideAccess of [false, true]) {
    await assert.rejects(() => payload.update({ collection: slug, id: doc.id, user: editor, overrideAccess, data: { _status: 'published' } as never }))
    await assert.rejects(() => payload.restoreVersion({ collection: slug, id: doc.version, user: editor, overrideAccess }))
    await assert.rejects(() => payload.delete({ collection: slug, id: doc.id, user: editor, overrideAccess }))
    await assert.rejects(() => payload.create({ collection: slug, user: editor, overrideAccess, data: { title: 'Bypass', site: sites[0].id } as never }))
  }
  await denied(await http(`editorial-fixture/${doc.id}`, 'PATCH', tokens[0], { _status: 'published' }))
  await denied(await http(`editorial-fixture/versions/${doc.version}`, 'POST', tokens[0]))
  await assert.rejects(() => local(editor, { ...command('edit', doc), content: { title: 'Moved', site: sites[1].id } }))
  await assert.rejects(() => local(editor, { ...command('submit', doc), state: 'approved' }))
  await assert.rejects(() => local(editor, { ...command('submit', doc), action: ['approve'] }))
  await denied(await http('editorial-fixture/editorial', 'POST', tokens[0], { ...command('submit', doc), action: ['approve'] }))
  await assert.rejects(() => local(publisher, command('publish', doc)))
  await local(editor, command('submit', doc))
  await assert.rejects(() => local(editor, command('approve', doc)))
  await assert.rejects(() => local(outsider, command('approve', doc)))
  await denied(await http('editorial-fixture/editorial', 'POST', tokens[0], command('approve', doc)))
  await denied(await http('editorial-fixture/editorial', 'POST', tokens[3], command('approve', doc)))
  const reviews = await Promise.allSettled([remote(tokens[1], command('approve', doc)), local(reviewer2, command('reject', doc))])
  assert.equal(reviews.filter(result => result.status === 'fulfilled').length, 1)
  // Normalize to approved regardless of which independent decision won.
  await local(editor, command('return', doc)); await local(editor, command('submit', doc)); await local(reviewer, command('approve', doc))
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
  await payload.db.pool.query('UPDATE _editorial_fixture_v SET version_title=$1 WHERE id=$2', ['Tampered', doc.version])
  await assert.rejects(() => local(publisher, command('publish', doc)), 'same native ID with different content must fail')
  await payload.db.pool.query('UPDATE _editorial_fixture_v SET version_title=$1 WHERE id=$2', ['Revision three', doc.version])
  await assert.rejects(() => local(outsider, command('publish', doc)))
  // Two processes cannot consume the same approval twice.
  const publishes = await Promise.allSettled([local(publisher, command('publish', doc)), remote(tokens[2], command('publish', doc))])
  assert.equal(publishes.filter(result => result.status === 'fulfilled').length, 1)
  const published = await payload.findByID({ collection: slug, id: doc.id, overrideAccess: false, user: editor, draft: false })
  assert.equal(Reflect.get(published, 'title'), 'Revision three')
  assert.equal(Reflect.get(published, '_status'), 'published')
  await denied(await http(`editorial-fixture/${doc.id}`, 'GET'))
  doc = await local(editor, command('edit', doc, { content: { title: 'Revision four' } }))
  await local(editor, command('submit', doc))
  await local(reviewer, command('approve', doc))
  await payload.delete({ collection: 'site-memberships', id: reviewerGrant.id, user: admin, overrideAccess: false })
  await assert.rejects(() => local(publisher, command('publish', doc)), 'reviewer revocation invalidates unconsumed approval')
  await local(editor, command('return', doc)); await local(editor, command('submit', doc))
  await assert.rejects(() => local(reviewer, command('approve', doc)))
  await denied(await http('editorial-fixture/editorial', 'POST', tokens[1], command('approve', doc)))
  await local(reviewer2, command('approve', doc))
  // Hold the actual authority guard, revoke, and queue a publish behind it.
  const client = await payload.db.pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('UPDATE illapa_authority_guard SET revision = revision + 1 WHERE id=1')
    await client.query("SELECT set_config('illapa.actor', $1, true)", [String(admin.id)])
    await client.query('DELETE FROM site_memberships WHERE id=$1', [publisherGrant.id])
    const pending = local(publisher, command('publish', doc))
    const checked = assert.rejects(() => pending)
    let queued = false
    for (let attempt = 0; attempt < 200 && !queued; attempt++) {
      const waiting = await client.query<{ queued: boolean }>(`SELECT EXISTS (SELECT 1 FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND query LIKE 'UPDATE illapa_authority_guard SET revision%'
        AND pid <> pg_backend_pid()) AS queued`)
      queued = waiting.rows[0].queued
      if (!queued) await setTimeout(10)
    }
    assert.ok(queued, 'publish must actually wait behind the uncommitted revocation')
    await client.query('COMMIT')
    await checked
  } finally { await client.query('ROLLBACK'); client.release() }
  await denied(await http('editorial-fixture/editorial', 'POST', tokens[2], command('publish', doc)))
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
  await denied(await http(`editorial-fixture/${secondDoc.id}?draft=true`, 'GET', tokens[0]))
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
} finally { await payload.destroy() }
