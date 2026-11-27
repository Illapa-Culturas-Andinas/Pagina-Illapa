/** U-SEC (TER-34/42/44): the CMS under the PostgreSQL runtime role.
 *
 * Runs with DATABASE_URL = illapa_app (provisioned by infrastructure/database/roles.sql,
 * schema migrated by illapa_owner) and the built CMS at CMS_TEST_REST_URL, also
 * running as illapa_app. Proves, against real PostgreSQL:
 *   1. the runtime role cannot run DDL, disable defences, assume other roles or
 *      rewrite/delete audit evidence;
 *   2. it cannot fabricate a publication (TER-9/10 ledger, declarative, media)
 *      from inconsistent rows, and what remains possible: impersonating real
 *      members who hold the roles (documented in docs/security/DATABASE_ROLES.md);
 *   3. the last active administrator survives demotion, deletion, locking and races;
 *   4. REST and Local API negatives: site isolation, revocation, blocked accounts,
 *      separation of duties, administrators without membership, policy delegations;
 *   5. TER-44 policy rounds across a policy version change.
 * Every user, site and record is synthetic. Never run against real data.
 */
import assert from 'node:assert/strict'
import { createLocalReq, getPayload, type TypedUser } from 'payload'
import sharp from 'sharp'
import config from '../src/payload.config'
import { declarativeCommand } from '../src/declarative/publication'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'

const rest = process.env.CMS_TEST_REST_URL
assert.ok(rest, 'REST integration is mandatory; start the built CMS (runtime role) and set CMS_TEST_REST_URL')
const readonlyURL = process.env.CMS_TEST_READONLY_DATABASE_URL
assert.ok(readonlyURL, 'CMS_TEST_READONLY_DATABASE_URL is required')
const database = new URL(process.env.DATABASE_URL || '')
assert.equal(decodeURIComponent(database.username), 'illapa_app', 'this suite must run as the runtime role')
assert.ok(/^\/illapa_[a-z0-9_]*test$/.test(database.pathname), 'disposable *_test database required')

const payload = await getPayload({ config })
const pool = payload.db.pool
type Pool = typeof pool
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PoolClient = { query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>; release: () => void }
const connect = () => pool.connect() as unknown as Promise<PoolClient>
const password = 'usec-disposable-password-20-plus'
const stamp = Date.now().toString(36)
type Actor = { user: TypedUser; token: string; id: number }

const http = (method: string, path: string, actor?: Actor, body?: unknown, headers: Record<string, string> = {}) => fetch(`${rest}/api/${path}`, {
  method, headers: { 'content-type': 'application/json', ...(actor ? { authorization: 'JWT ' + actor.token } : {}), ...headers },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})
async function expectStatus(response: Response, status: number | number[], label: string) {
  const text = await response.text()
  assert.ok([status].flat().includes(response.status), `${label}: expected ${status}, got ${response.status} ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : undefined
}
function chain(error: unknown) {
  const seen: string[] = []
  let current = error as { message?: string; code?: string; cause?: unknown } | undefined
  while (current) { seen.push(`${current.code ?? ''} ${current.message ?? ''}`); current = current.cause as typeof current }
  return seen.join(' | ')
}
const rejects = (promise: Promise<unknown>, pattern: RegExp, label: string) =>
  assert.rejects(promise, (error: unknown) => { assert.match(chain(error), pattern, label); return true })
const DENIED = /42501|permission denied|must be owner|must be superuser|not allowed|permission/i
const REFUSED = /23514/

/** Runs statements on one runtime connection inside a transaction that is always rolled back. */
async function attempt(statements: (client: PoolClient) => Promise<unknown>, keep = false) {
  const client = await connect()
  try {
    await client.query('BEGIN')
    const result = await statements(client)
    await client.query(keep ? 'COMMIT' : 'ROLLBACK')
    return result
  } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error } finally { client.release() }
}
const one = (text: string, params: unknown[] = []) => attempt(client => client.query(text, params))
/** Local API read with overrideAccess:false: denial is either Forbidden or an empty result. */
async function invisible(collection: 'declarative-entries' | 'media', user: TypedUser, label: string) {
  try { assert.equal((await payload.find({ collection, user, overrideAccess: false })).totalDocs, 0, label) }
  catch (error) { assert.match(chain(error), /Forbidden|not allowed/, label) }
}
const rows = async <T extends object>(text: string, params: unknown[] = []) => (await pool.query(text, params)).rows as T[]

try {
  // ---------- 0. Identity of the connection ----------
  const [who] = await rows<{ user: string; superuser: boolean; owner: boolean }>(`SELECT current_user AS user,
    (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS superuser,
    pg_has_role(current_user, 'illapa_owner', 'MEMBER') AS owner`)
  assert.deepEqual(who, { user: 'illapa_app', superuser: false, owner: false })
  const [owned] = await rows<{ total: number }>(`SELECT count(*)::integer AS total FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relowner <> 'illapa_owner'::regrole AND c.relkind IN ('r', 'v', 'S', 'm', 'p')`)
  assert.equal(owned.total, 0, 'every relation belongs to illapa_owner')

  // ---------- Fixture (Local API as the runtime role) ----------
  const login = async (email: string) => (await expectStatus(await http('POST', 'users/login', undefined, { email, password }), 200, 'login')).token as string
  const [existing] = await rows<{ id: number }>(`SELECT id FROM users WHERE role = 'administrator'
    AND (lock_until IS NULL OR lock_until <= now()) ORDER BY id LIMIT 1`)
  const seed = existing ? await payload.findByID({ collection: 'users', id: existing.id, overrideAccess: true, depth: 0 })
    : await provisionAdministrator(payload, `usec-seed-${stamp}@example.test`, password)
  const seedUser = { ...seed, collection: 'users' } as TypedUser
  const person = async (name: string, role: 'member' | 'administrator' = 'member'): Promise<Actor> => {
    const doc = await payload.create({ collection: 'users', user: seedUser, overrideAccess: false,
      data: { email: `usec-${name}-${stamp}@example.test`, password, role } })
    return { user: { ...doc, collection: 'users' } as TypedUser, token: await login(doc.email), id: doc.id }
  }
  const admin = await person('admin', 'administrator'), admin2 = await person('admin2', 'administrator')
  const [editor, reviewer, reviewer2, publisher, outsider, editorB, delegate, blocked, both, edpub] = await Promise.all(
    ['editor', 'reviewer', 'reviewer2', 'publisher', 'outsider', 'editorb', 'delegate', 'blocked', 'both', 'edpub'].map(name => person(name)))
  const site = async (siteId: string) => (await payload.create({ collection: 'sites', user: admin.user, overrideAccess: false,
    data: { siteId, name: siteId, primaryLocale: 'en', market: 'global', status: 'active' } })).id as number
  const keyA = `usec-a${stamp}`, keyB = `usec-b${stamp}`
  const a = await site(keyA), b = await site(keyB)
  const grant = async (whom: Actor, where: number, role: 'editor' | 'reviewer' | 'publisher') => (await payload.create({
    collection: 'site-memberships', user: admin.user, overrideAccess: false, data: { user: whom.id, site: where, role } })).id
  const grants: Record<string, number | string> = {}
  for (const [whom, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [reviewer2, 'reviewer'], [publisher, 'publisher'],
    [blocked, 'editor'], [both, 'editor'], [both, 'reviewer'], [edpub, 'editor'], [edpub, 'publisher']] as const) grants[`${whom.id}:${role}`] = await grant(whom, a, role)
  await grant(editorB, b, 'editor')
  const define = async (where: number, key: string) => (await expectStatus(await http('POST', 'declarative-definitions', admin,
    { site: where, key, version: 1, label: 'Guide', attributes: [{ key: 'title', label: 'Title', type: 'text', required: true, isPublic: true }] }),
  201, 'define')).doc.id as number
  const typeA = await define(a, 'guide'), typeB = await define(b, 'guide')
  const entry = async (whom: Actor, definition: number, title: string) => (await expectStatus(await http('POST', 'declarative-entries', whom,
    { definition, values: { title } }), 201, 'create entry')).doc as { id: number; revision: number }
  const step = (whom: Actor, action: string, id: number, revision = 1) => http('POST', 'declarative-entries/workflow', whom, { action, id, expectedRevision: revision })

  // ---------- 1. The runtime role cannot change the rules ----------
  for (const [label, statement] of [
    ['create table', 'CREATE TABLE usec_probe (id integer)'],
    ['shadow table in pg_temp', 'CREATE TEMP TABLE users (id integer, role text, lock_until timestamptz)'],
    ['create function', 'CREATE FUNCTION public.usec_probe() RETURNS integer LANGUAGE sql AS $$ SELECT 1 $$'],
    ['replace trigger function', `CREATE OR REPLACE FUNCTION illapa_immutable_evidence() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$`],
    ['disable all triggers', 'ALTER TABLE editorial_events DISABLE TRIGGER ALL'],
    ['disable ledger authority', 'ALTER TABLE editorial_events DISABLE TRIGGER illapa_editorial_event_authority'],
    ['disable immutability', 'ALTER TABLE declarative_events DISABLE TRIGGER immutable_declarative_events'],
    ['drop trigger', 'DROP TRIGGER illapa_authority_protection ON users'],
    ['replica mode', 'SET session_replication_role = replica'],
    ['assume owner', 'SET ROLE illapa_owner'],
    ['session owner', 'SET SESSION AUTHORIZATION illapa_owner'],
    ['grant itself', 'GRANT illapa_owner TO illapa_app'],
    ['alter own role', 'ALTER ROLE illapa_app SUPERUSER'],
    ['reapply matrix', 'SELECT illapa_apply_privileges()'],
    ['add column', 'ALTER TABLE users ADD COLUMN usec_probe integer'],
    ['drop table', 'DROP TABLE editorial_events'],
    ['create schema', 'CREATE SCHEMA usec_probe'],
  ] as const) await rejects(one(statement), DENIED, `runtime: ${label}`)

  // ---------- 2. Evidence cannot be rewritten, deleted or written directly ----------
  for (const table of ['editorial_events', 'editorial_revisions', 'declarative_events', 'membership_events', 'media_events',
    'media_withdrawals', 'route_events', 'declarative_exposures', 'editorial_policies', 'policy_delegations', 'payload_migrations',
    'declarative_definitions', 'declarative_definitions_attributes']) {
    const [{ column }] = await rows<{ column: string }>(`SELECT column_name AS column FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position LIMIT 1`, [table])
    await rejects(one(`UPDATE ${table} SET "${column}" = "${column}"`), /42501|23514|permission|immutable/i, `update ${table}`)
    await rejects(one(`DELETE FROM ${table}`), /42501|23514|permission|immutable/i, `delete ${table}`)
    await rejects(one(`TRUNCATE ${table} CASCADE`), DENIED, `truncate ${table}`)
  }
  for (const table of ['editorial_resources', 'declarative_entries', 'media', 'users', 'sites']) await rejects(one(`TRUNCATE ${table} CASCADE`), DENIED, `truncate ${table}`)
  await rejects(one('DELETE FROM editorial_resources'), DENIED, 'delete working pointers')
  await rejects(one(`INSERT INTO declarative_events (collection, document_id, site_id, actor_id, operation, definition_id, revision, snapshot)
    VALUES ('declarative-entries', 1, ${a}, ${editor.id}, 'create', ${typeA}, 1, '{}')`), DENIED, 'forge a declarative snapshot')
  await rejects(one(`INSERT INTO membership_events (actor_id, operation, user_id, site_id, role) VALUES (${admin.id}, 'INSERT', ${outsider.id}, ${a}, 'editor')`), DENIED, 'forge membership audit')
  await rejects(one(`INSERT INTO payload_migrations (name, batch) VALUES ('usec_forged', 99)`), DENIED, 'forge migration history')
  await rejects(one('UPDATE illapa_authority_guard SET id = 2'), DENIED, 'guard identity')
  await rejects(one('DELETE FROM illapa_authority_guard'), DENIED, 'guard removal')
  await one('UPDATE illapa_authority_guard SET revision = revision + 1 WHERE id = 1') // the only permitted write

  // ---------- 3. Fabrication through the ledger ----------
  const target = await entry(editor, typeA, 'Real draft')
  const event = (action: string, actor: number, id = target.id, version = '1', policy: number | null = null) =>
    `INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action, policy_id) VALUES ('declarative-entries', '${id}', '${version}', ${actor}, '${action}', ${policy})`
  await rejects(one(event('publish', publisher.id)), REFUSED, 'publish an unreviewed draft')
  await rejects(one(event('publish', outsider.id)), REFUSED, 'publish as non-member')
  await rejects(one(event('publish', admin.id)), REFUSED, 'publish as administrator without membership')
  await rejects(one(event('approve', reviewer.id)), REFUSED, 'approve without submission')
  await rejects(attempt(async client => { await client.query(event('submit', editor.id)); await client.query(event('approve', editor.id)) }), REFUSED, 'self approval')
  await rejects(attempt(async client => { await client.query(event('submit', editor.id)); await client.query(event('approve', both.id)); await client.query(event('approve', both.id)) }), REFUSED, 'double vote')
  await rejects(attempt(async client => { await client.query(event('submit', editor.id)); await client.query(event('approve', reviewer.id)); await client.query(event('publish', reviewer.id)) }), REFUSED, 'reviewer publishes')
  await rejects(one(event('withdraw', publisher.id)), REFUSED, 'withdraw what was never published')
  await rejects(one(event('submit', editorB.id)), REFUSED, 'editor of another site')
  await rejects(one(event('create', editor.id, target.id, '1')), REFUSED, 'second creation record')
  await rejects(one(event('publish', publisher.id, target.id, '7')), REFUSED, 'non-existent revision')
  await rejects(one(`INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action) VALUES ('pages', '999999', '1', ${publisher.id}, 'publish')`), REFUSED, 'TER-10 publication without resource')
  await rejects(one(`INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash)
    VALUES ('declarative-entries', '${target.id}', '2', ${editor.id}, ${a}, repeat('a', 64))`), REFUSED, 'revision without snapshot')
  await rejects(one(`INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash)
    VALUES ('pages', '999999', '1', ${outsider.id}, ${a}, repeat('a', 64))`), REFUSED, 'TER-10 revision by non-editor')
  await rejects(one(`UPDATE editorial_resources SET version_id = '7' WHERE collection = 'declarative-entries' AND document_id = '${target.id}'`), REFUSED, 'point to unrecorded revision')
  await rejects(one(`UPDATE editorial_resources SET site_id = ${b} WHERE collection = 'declarative-entries' AND document_id = '${target.id}'`), REFUSED, 'move resource across sites')
  await rejects(one(`UPDATE declarative_entries SET revision = revision + 1, "values" = '{"title":"forged"}' WHERE id = ${target.id}`), REFUSED, 'entry write without attested editor')
  // A policy exists: a submission must fix it, never a laxer NULL or older one.
  const policy = await payload.create({ collection: 'editorial-policies', user: admin.user, overrideAccess: false,
    data: { siteKey: keyA, model: 'declarative-entries', revision: 1, reviewers: 2 } as never })
  await rejects(one(event('submit', editor.id)), REFUSED, 'submission without the current policy')
  await rejects(attempt(async client => {
    await client.query(event('submit', editor.id, target.id, '1', policy.id as number)); await client.query(event('approve', reviewer.id))
    await client.query(event('publish', publisher.id))
  }), REFUSED, 'publication below the policy quorum')
  // Residual risk, asserted so that it stays documented: with the runtime credential,
  // a coherent chain naming real members who hold the roles is accepted.
  await attempt(async client => {
    await client.query(event('submit', editor.id, target.id, '1', policy.id as number))
    await client.query(event('approve', reviewer.id)); await client.query(event('approve', reviewer2.id))
    await client.query(event('publish', publisher.id))
  })
  assert.equal((await rows(`SELECT 1 FROM editorial_events WHERE collection = 'declarative-entries' AND document_id = $1 AND action = 'publish'`, [String(target.id)])).length, 0, 'rolled back')

  // Media: no publication without an independent reviewer and the publisher's event.
  const media = (state = 'draft', author = editor.id) => `INSERT INTO media (site_id, rights_holder, license, rights_evidence, revision, state, author_id, manifest)
    VALUES (${a}, 'Fixture', 'CC0', 'Synthetic', gen_random_uuid()::text, '${state}', ${author}, '{}') RETURNING id, revision`
  await rejects(one(media('published')), REFUSED, 'insert published media')
  await rejects(one(media('draft', outsider.id)), REFUSED, 'media by non-editor')
  await rejects(attempt(async client => { const { rows: [m] } = await client.query(media()); await client.query(`UPDATE media SET state = 'published' WHERE id = ${m.id}`) }), REFUSED, 'skip media review')
  await rejects(attempt(async client => { const { rows: [m] } = await client.query(media()); await client.query(`UPDATE media SET state = 'in-review' WHERE id = ${m.id}`)
    await client.query('SET CONSTRAINTS ALL IMMEDIATE') }), REFUSED, 'transition without its event (deferred)')
  await rejects(attempt(async client => {
    const { rows: [m] } = await client.query(media())
    await client.query(`UPDATE media SET state = 'in-review' WHERE id = ${m.id}`)
    await client.query(`INSERT INTO media_events (media_id, revision, action, actor_id) VALUES (${m.id}, '${m.revision}', 'submit', ${editor.id})`)
    await client.query(`UPDATE media SET state = 'approved', reviewer_id = ${editor.id} WHERE id = ${m.id}`)
  }), REFUSED, 'media self review')
  await rejects(attempt(async client => {
    const { rows: [m] } = await client.query(media())
    await client.query(`UPDATE media SET state = 'in-review' WHERE id = ${m.id}`)
    await client.query(`INSERT INTO media_events (media_id, revision, action, actor_id) VALUES (${m.id}, '${m.revision}', 'submit', ${editor.id})`)
    await client.query(`UPDATE media SET state = 'approved', reviewer_id = ${reviewer.id} WHERE id = ${m.id}`)
    await client.query(`INSERT INTO media_events (media_id, revision, action, actor_id) VALUES (${m.id}, '${m.revision}', 'approve', ${reviewer.id})`)
    await client.query(`UPDATE media SET state = 'published' WHERE id = ${m.id}`)
    await client.query(`INSERT INTO media_events (media_id, revision, action, actor_id) VALUES (${m.id}, '${m.revision}', 'publish', ${outsider.id})`)
  }), REFUSED, 'media published by non-publisher')

  // Memberships: an attested current administrator other than the grantee is required.
  const membership = (actor: number | null, user: number) => attempt(async client => {
    if (actor !== null) await client.query(`SELECT set_config('illapa.actor', $1, true)`, [String(actor)])
    await client.query(`INSERT INTO site_memberships (user_id, site_id, role, updated_at, created_at) VALUES (${user}, ${a}, 'publisher', now(), now())`)
  })
  await rejects(membership(null, outsider.id), REFUSED, 'grant without actor')
  await rejects(membership(editor.id, outsider.id), REFUSED, 'grant by non-administrator')
  await rejects(membership(admin.id, admin.id), /Self membership/, 'self grant')
  await rejects(one(`UPDATE site_memberships SET role = 'publisher' WHERE user_id = ${editor.id}`), REFUSED, 'edit a grant')

  // ---------- 4. Last active administrator ----------
  const admins = (await rows<{ id: number }>(`SELECT id FROM users WHERE role = 'administrator' AND id NOT IN ($1, $2)
    AND (lock_until IS NULL OR lock_until <= now())`, [admin.id, admin2.id])).map(row => row.id)
  // Leave exactly admin and admin2 active, inside rolled-back transactions.
  const onlyTwo = async (client: PoolClient) => { if (admins.length) await client.query(`UPDATE users SET lock_until = now() + interval '1 hour' WHERE id = ANY($1)`, [admins]) }
  for (const [label, statement] of [
    ['demote', `UPDATE users SET role = 'member' WHERE id = ${admin.id}`],
    ['delete', `DELETE FROM users WHERE id = ${admin.id}`],
    ['lock', `UPDATE users SET lock_until = now() + interval '1 hour' WHERE id = ${admin.id}`],
    ['lock everyone', `UPDATE users SET lock_until = now() + interval '1 day' WHERE role = 'administrator'`],
  ] as const) {
    await rejects(attempt(async client => {
      await onlyTwo(client)
      await client.query(`UPDATE users SET role = 'member' WHERE id = ${admin2.id}`)
      await client.query(statement)
    }), /last administrator/, `last administrator: ${label}`)
  }
  // The authentication lockout (temporary, Payload lockTime) still applies to the last one.
  await attempt(async client => {
    await onlyTwo(client)
    await client.query(`UPDATE users SET role = 'member' WHERE id = ${admin2.id}`)
    await client.query(`UPDATE users SET lock_until = now() + interval '10 minutes', login_attempts = 5 WHERE id = ${admin.id}`)
  })
  // Concurrent cross-demotion on two connections: exactly one commits.
  {
    const first = await connect(), second = await connect()
    try {
      await first.query('BEGIN'); await onlyTwo(first); await first.query('COMMIT')
      await first.query('BEGIN'); await second.query('BEGIN')
      await first.query(`UPDATE users SET role = 'member' WHERE id = ${admin2.id}`)
      const blockedDemotion = second.query(`UPDATE users SET role = 'member' WHERE id = ${admin.id}`).then(() => 'committed', error => chain(error))
      await new Promise(resolve => setTimeout(resolve, 300))
      await first.query('COMMIT')
      assert.match(await blockedDemotion, /last administrator/, 'the waiting demotion observes the committed one')
      await second.query('ROLLBACK')
    } finally {
      await first.query(`UPDATE users SET role = 'administrator' WHERE id = ${admin2.id}`).catch(() => undefined)
      if (admins.length) await first.query('UPDATE users SET lock_until = NULL WHERE id = ANY($1)', [admins]).catch(() => undefined)
      first.release(); second.release()
    }
  }
  // Application: a clear 409 for the last one, through REST and Local API.
  {
    if (admins.length) await pool.query(`UPDATE users SET lock_until = now() + interval '1 hour' WHERE id = ANY($1)`, [admins])
    try {
      await expectStatus(await http('PATCH', `users/${admin2.id}`, admin, { role: 'member' }), 200, 'demote second administrator')
      await expectStatus(await http('PATCH', `users/${admin.id}`, admin, { role: 'member' }), 409, 'REST demotion of the last administrator')
      await expectStatus(await http('DELETE', `users/${admin.id}`, admin), [403, 409], 'REST deletion of the last administrator')
      await rejects(payload.delete({ collection: 'users', id: admin.id, user: admin.user, overrideAccess: false }), /last administrator/, 'Local API deletion')
      await rejects(payload.update({ collection: 'users', id: admin.id, user: admin.user, overrideAccess: false, data: { role: 'member' } }), /last administrator/, 'Local API demotion')
      assert.equal((await rows<{ role: string }>('SELECT role FROM users WHERE id = $1', [admin.id]))[0].role, 'administrator')
    } finally {
      await pool.query(`UPDATE users SET role = 'administrator' WHERE id = $1`, [admin2.id])
      if (admins.length) await pool.query('UPDATE users SET lock_until = NULL WHERE id = ANY($1)', [admins])
    }
    // Demotion revoked admin2's sessions (TER-8); a new login is required.
    await expectStatus(await http('GET', 'sites', admin2), [401, 403], 'revoked session stays revoked')
    admin2.token = await login(String(admin2.user.email))
  }

  // ---------- 5. REST and Local API negatives ----------
  // Site isolation.
  const own = await entry(editor, typeA, 'Site A draft')
  await expectStatus(await http('POST', 'declarative-entries', editorB, { definition: typeA, values: { title: 'cross' } }), 403, 'cross-site create')
  await expectStatus(await http('GET', `declarative-entries/workflow?id=${own.id}`, editorB), 403, 'cross-site workflow status')
  await expectStatus(await step(editorB, 'submit', own.id), 403, 'cross-site submit')
  const listed = await expectStatus(await http('GET', `declarative-entries?where[id][equals]=${own.id}`, editorB), [200, 403], 'cross-site read')
  assert.ok(!listed?.docs?.length, 'no foreign drafts')
  assert.equal((await payload.find({ collection: 'declarative-entries', user: editorB.user, overrideAccess: false, where: { id: { equals: own.id } } })).totalDocs, 0, 'Local API isolation')
  await expectStatus(await http('POST', 'declarative-entries', editorB, { definition: typeB, values: { title: 'own site' } }), 201, 'own site create')
  // Separation of duties and no self-approval.
  const mine = await entry(both, typeA, 'Author and reviewer')
  await expectStatus(await step(both, 'submit', mine.id), 200, 'submit own')
  await expectStatus(await step(both, 'approve', mine.id), 403, 'self approval by REST')
  await rejects(declarativeCommand(await createLocalReq({ user: both.user }, payload), { action: 'approve', id: mine.id, expectedRevision: 1 }), /Author cannot review/, 'self approval by Local API')
  await expectStatus(await step(reviewer, 'publish', mine.id), 403, 'reviewer cannot publish')
  // Administrator without membership: no editorial role, no drafts.
  await expectStatus(await http('POST', 'declarative-entries', admin, { definition: typeA, values: { title: 'admin' } }), 403, 'administrator create')
  await expectStatus(await http('GET', `declarative-entries/workflow?id=${own.id}`, admin), 403, 'administrator workflow status')
  for (const action of ['submit', 'approve', 'publish', 'archive']) await expectStatus(await step(admin, action, own.id), 403, `administrator ${action}`)
  await invisible('declarative-entries', admin.user, 'administrator reads no records')
  await expectStatus(await http('GET', `editorial/workspace?siteId=${keyA}`, admin), 403, 'administrator workspace')
  // Blocked account: editorial, workspace and media.
  const blockedDraft = await entry(blocked, typeA, 'Before blocking')
  await pool.query(`UPDATE users SET lock_until = now() + interval '1 hour' WHERE id = $1`, [blocked.id])
  try {
    await expectStatus(await http('POST', 'declarative-entries', blocked, { definition: typeA, values: { title: 'blocked' } }), [401, 403], 'blocked create')
    await expectStatus(await step(blocked, 'submit', blockedDraft.id), [401, 403], 'blocked submit')
    await expectStatus(await http('GET', `declarative-entries/workflow?id=${blockedDraft.id}`, blocked), [401, 403], 'blocked workflow status')
    await expectStatus(await http('GET', `editorial/workspace?siteId=${keyA}`, blocked), [401, 403], 'blocked workspace')
    const blockedMedia = await expectStatus(await http('GET', 'media', blocked), [200, 401, 403], 'blocked media list')
    assert.ok(!blockedMedia?.docs?.length, 'blocked account lists no media')
    const form = new FormData(); form.set('siteId', keyA); form.set('title', 't'); form.set('alt', 'a'); form.set('rightsHolder', 'h'); form.set('license', 'l'); form.set('rightsEvidence', 'e')
    form.set('file', new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), 'probe.png')
    const upload = await fetch(`${rest}/api/editorial/media/upload`, { method: 'POST', headers: { authorization: 'JWT ' + blocked.token }, body: form })
    assert.ok([401, 403].includes(upload.status), `blocked upload: ${upload.status}`)
    await expectStatus(await http('POST', 'editorial/media/transition', blocked, { id: 1, revision: 'x', action: 'submit' }), [401, 403], 'blocked media transition')
    await invisible('media', blocked.user, 'Local API blocked media')
  } finally { await pool.query('UPDATE users SET lock_until = NULL WHERE id = $1', [blocked.id]) }
  // Revocation takes effect for the next request with the same JWT.
  await expectStatus(await http('DELETE', `site-memberships/${grants[`${blocked.id}:editor`]}`, admin), 200, 'revoke')
  await expectStatus(await http('POST', 'declarative-entries', blocked, { definition: typeA, values: { title: 'revoked' } }), 403, 'revoked create')
  await expectStatus(await step(blocked, 'submit', blockedDraft.id), 403, 'revoked submit')
  await expectStatus(await http('DELETE', `site-memberships/${grants[`${editor.id}:editor`]}`, editor), 403, 'member cannot revoke')

  // Policy delegations by REST.
  const delegation = (whom: Actor, body: object) => http('POST', 'policy-delegations', whom, body)
  for (const whom of [editor, delegate, outsider]) await expectStatus(await delegation(whom, { siteKey: keyA, user: delegate.id, decision: 'grant' }), 403, 'non-administrator delegation')
  await expectStatus(await delegation(admin, { siteKey: keyA, user: admin.id, decision: 'grant' }), 403, 'self delegation')
  await expectStatus(await delegation(admin, { siteKey: keyA, user: delegate.id, decision: 'grant', actor: outsider.id }), 400, 'client actor')
  const granted = (await expectStatus(await delegation(admin, { siteKey: keyA, user: delegate.id, decision: 'grant' }), 201, 'delegate')).doc
  assert.equal(granted.actor, admin.id)
  await expectStatus(await http('PATCH', `policy-delegations/${granted.id}`, admin, { decision: 'revoke' }), [403, 405], 'delegation update')
  await expectStatus(await http('DELETE', `policy-delegations/${granted.id}`, admin), [403, 405], 'delegation delete')
  await rejects(payload.create({ collection: 'policy-delegations', user: delegate.user, overrideAccess: false, data: { siteKey: keyA, user: outsider.id, decision: 'grant' } as never }), /Forbidden|not allowed|403|Independent/i, 'Local API delegation by delegate')
  // The delegate governs policies of that site only, and reads no drafts.
  const policyBody = (siteKey: string, revision: number, reviewers = 1) => ({ siteKey, model: 'declarative-entries', revision, reviewers })
  await expectStatus(await http('POST', 'editorial-policies', delegate, policyBody(keyB, 1)), 403, 'delegate on another site')
  await expectStatus(await http('POST', 'editorial-policies', delegate, policyBody(keyA, 5)), 409, 'non-consecutive policy')
  await expectStatus(await http('GET', `declarative-entries/workflow?id=${own.id}`, delegate), 403, 'delegate workflow status')
  await invisible('declarative-entries', delegate.user, 'delegate reads no drafts')

  // ---------- 6. TER-44: a new policy version does not change a round in progress ----------
  const round = await entry(editor, typeA, 'Policy round')
  await expectStatus(await step(editor, 'submit', round.id), 200, 'submit under v1 (two reviewers)')
  await expectStatus(await http('POST', 'editorial-policies', delegate, policyBody(keyA, 2, 1)), 201, 'delegate publishes v2 (one reviewer)')
  const first = await expectStatus(await step(reviewer, 'approve', round.id), 200, 'first vote')
  assert.equal(first.state, 'in-review', 'v1 still requires two reviewers')
  await expectStatus(await step(publisher, 'publish', round.id), 409, 'no publication below the fixed quorum')
  await expectStatus(await step(reviewer2, 'approve', round.id), 200, 'second vote')
  await expectStatus(await step(editor, 'return', round.id), 200, 'return')
  await expectStatus(await step(editor, 'submit', round.id), 200, 'resubmit under v2')
  const [submissions] = await rows<{ policies: number[] }>(`SELECT array_agg(p.revision::integer ORDER BY e.id) AS policies FROM editorial_events e
    JOIN editorial_policies p ON p.id = e.policy_id WHERE e.collection = 'declarative-entries' AND e.document_id = $1 AND e.action = 'submit'`, [String(round.id)])
  assert.deepEqual(submissions.policies, [1, 2], 'each round fixes the policy current at its submission')
  const single = await expectStatus(await step(reviewer, 'approve', round.id), 200, 'v2 single vote')
  assert.equal(single.state, 'approved')
  // Revoking the delegation removes policy authority; the issued version and its evidence remain.
  await expectStatus(await delegation(admin2, { siteKey: keyA, user: delegate.id, decision: 'revoke' }), 201, 'revoke delegation')
  await expectStatus(await http('POST', 'editorial-policies', delegate, policyBody(keyA, 3)), 403, 'revoked delegate')
  assert.equal((await rows('SELECT 1 FROM editorial_policies WHERE site_key = $1', [keyA])).length, 2)
  // Concurrent creation of the same policy version: exactly one succeeds.
  const race = await Promise.all([http('POST', 'editorial-policies', admin, policyBody(keyA, 3)), http('POST', 'editorial-policies', admin2, policyBody(keyA, 3))])
  assert.deepEqual(race.map(response => response.status).sort(), [201, 409], 'one policy version per number')
  // Independent publisher (TER-44) with the TER-42 rule: no author of any revision of the record.
  await expectStatus(await http('POST', 'editorial-policies', admin, { ...policyBody(keyA, 4), independentPublisher: true }), 201, 'independent policy v4')
  const shared = await entry(edpub, typeA, 'Written by an editor who also publishes')
  await expectStatus(await http('PATCH', `declarative-entries/${shared.id}`, editor, { revision: 1, values: { title: 'Revised by another editor' } }), 200, 'second author')
  await expectStatus(await step(editor, 'submit', shared.id, 2), 200, 'submit under v4')
  await expectStatus(await step(reviewer2, 'approve', shared.id, 2), 200, 'independent approval')
  await expectStatus(await step(edpub, 'publish', shared.id, 2), 403, 'an earlier author is not an independent publisher')
  await rejects(one(event('publish', edpub.id, shared.id, '2')), REFUSED, 'SQL: earlier author as independent publisher')
  await expectStatus(await step(publisher, 'publish', shared.id, 2), 200, 'independent publisher publishes')
  // A revoked reviewer's vote no longer counts at publication.
  await expectStatus(await http('DELETE', `site-memberships/${grants[`${reviewer.id}:reviewer`]}`, admin), 200, 'revoke reviewer')
  await expectStatus(await step(publisher, 'publish', round.id), 409, 'publication after reviewer revocation')

  // ---------- 7. Media through the application, as illapa_app, and private delivery ----------
  const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#557799' } }).png().toBuffer()
  const form = new FormData()
  for (const [name, value] of [['siteId', keyA], ['title', 'Fixture'], ['alt', 'Synthetic fixture'], ['rightsHolder', 'Illapa test'],
    ['license', 'Test only'], ['rightsEvidence', 'Synthetic image generated by the test']]) form.set(name, value)
  form.set('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'fixture.png')
  const uploaded = await fetch(`${rest}/api/editorial/media/upload`, { method: 'POST', headers: { authorization: 'JWT ' + editor.token }, body: form })
  const upload = await expectStatus(uploaded, 201, 'editor uploads') as { id: number; revision: string }
  const transition = (whom: Actor, action: string) => http('POST', 'editorial/media/transition', whom, { id: upload.id, revision: upload.revision, action })
  await expectStatus(await transition(editor, 'submit'), 200, 'media submit')
  await expectStatus(await transition(editor, 'approve'), 403, 'media self review')
  await expectStatus(await transition(reviewer2, 'publish'), 403, 'reviewer cannot publish media')
  await expectStatus(await transition(reviewer2, 'approve'), 200, 'media approval')
  await expectStatus(await transition(publisher, 'publish'), 200, 'media publication')
  const asset = (whom?: Actor) => fetch(`${rest}/assets/${upload.revision}/original`, { headers: whom ? { authorization: 'JWT ' + whom.token } : {} })
  assert.equal((await asset(publisher)).status, 200, 'member receives the published asset')
  assert.equal((await asset(outsider)).status, 404, 'non-member asset')
  assert.equal((await asset()).status, 404, 'anonymous asset')
  await pool.query(`UPDATE users SET lock_until = now() + interval '1 hour' WHERE id = $1`, [publisher.id])
  try {
    assert.equal((await asset(publisher)).status, 404, 'blocked account asset')
    await expectStatus(await transition(publisher, 'withdraw'), [401, 403], 'blocked media withdrawal')
  } finally { await pool.query('UPDATE users SET lock_until = NULL WHERE id = $1', [publisher.id]) }

  // ---------- 8. Read-only role ----------
  const { pg } = payload.db as unknown as { pg: { Pool: new (options: { connectionString: string; max: number }) => Pool } }
  const reader = new pg.Pool({ connectionString: readonlyURL, max: 1 })
  try {
    const [count] = (await reader.query('SELECT count(*)::integer AS total FROM editorial_events')).rows
    assert.ok(count.total > 0, 'the read role can audit')
    await rejects(reader.query(`UPDATE sites SET name = name`), /25006|read-only|42501|permission/i, 'read role cannot write')
    await rejects(reader.query(`INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action) VALUES ('x', '1', '1', 1, 'create')`), /25006|read-only|42501|permission/i, 'read role cannot append')
  } finally { await reader.end() }

  console.log('U-SEC: runtime role, ledger, media, memberships, last administrator, REST/Local API negatives and TER-44 rounds passed')
} finally {
  await payload.destroy()
}
