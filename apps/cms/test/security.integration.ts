/** U-SEC (TER-34/42/44): the CMS under the PostgreSQL runtime role.
 *
 * Runs with DATABASE_URL = illapa_app (provisioned by infrastructure/database/roles.sql,
 * schema migrated by illapa_owner) and the built CMS at CMS_TEST_REST_URL, also
 * running as illapa_app. Proves, against real PostgreSQL:
 *   1. the runtime role cannot run DDL, disable defences, assume other roles or
 *      rewrite/delete audit evidence;
 *   2. it cannot fabricate a publication (TER-9/10 ledger, declarative, media,
 *      routes, relations, site activation): incoherent rows are refused by the
 *      authority triggers and coherent rows naming real members are refused
 *      without the application attestation (ILLAPA_ATTESTATION_KEY), including a
 *      replayed or re-targeted legitimate attestation; with the key (the CMS
 *      process, outside the boundary) the authority rules still apply;
 *   3. the last recoverable administrator survives demotion, deletion, locking,
 *      extension of a current lock and races;
 *   4. REST and Local API negatives: site isolation, revocation, blocked accounts,
 *      separation of duties, administrators without membership, policy delegations;
 *   5. TER-44 policy rounds across a policy version change;
 *   6. a valid draft revision is never served publicly however the rows are
 *      written (route claims, route events, relations, revisions, native
 *      versions, site activation), decisions are ordered by the database and a
 *      confirmed withdrawal prevails;
 *   7. identity chain (TER-34 P1): with the runtime credential alone, in a pool
 *      of its own and without the key, accounts, password hashes, reset tokens,
 *      roles, lockouts, sessions, memberships, delegations and policies cannot
 *      be written, so nobody can sign in and publish with them; the same SQL
 *      with the CMS identity and administrator attestations completes the whole chain up to an
 *      anonymous public read (positive control), and login, lockout, unlock,
 *      password reset, refresh and logout keep working through the CMS.
 * Every user, site and record is synthetic. Never run against real data.
 */
import assert from 'node:assert/strict'
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { createLocalReq, getPayload, type TypedUser } from 'payload'
import sharp from 'sharp'
import config from '../src/payload.config'
import { declarativeCommand } from '../src/declarative/publication'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { attestationKey, attestationValue, type AttestationKey, type AttestationKind, type AttestedRow } from '../src/operations/attestation'
import { authorityActorAttestationValue, identityAttestationValue, identityServiceActor } from '../src/operations/identityAttestation'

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
type ErrorLink = { name?: string; status?: number; message?: string; code?: string; cause?: unknown }
/** Error chain text. `name` and HTTP `status` are stable; Payload's own messages follow the admin language. */
function chain(error: unknown) {
  const seen: string[] = []
  let current = error as ErrorLink | undefined
  while (current) { seen.push(`${current.name ?? ''} ${current.status ?? ''} ${current.code ?? ''} ${current.message ?? ''}`); current = current.cause as typeof current }
  return seen.join(' | ')
}
/** Payload's access denial (class Forbidden: name 'Forbidden', status 403), independent of the i18n language. */
const isForbidden = (error: unknown) => (error as ErrorLink | undefined)?.name === 'Forbidden' && (error as ErrorLink).status === 403
const rejects = (promise: Promise<unknown>, pattern: RegExp, label: string) =>
  assert.rejects(promise, (error: unknown) => { assert.match(chain(error), pattern, label); return true })
const DENIED = /42501|permission denied|must be owner|must be superuser|not allowed|permission/i
const REFUSED = /23514/

/** Runs statements on one runtime connection inside a transaction that is always rolled back. */
async function attempt<T>(statements: (client: PoolClient) => Promise<T>, keep = false): Promise<T> {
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
  let totalDocs: number
  try { totalDocs = (await payload.find({ collection, user, overrideAccess: false })).totalDocs }
  catch (error) { assert.ok(isForbidden(error), `${label}: expected Forbidden (403), got ${chain(error)}`); return }
  assert.equal(totalDocs, 0, label)
}
const rows = async <T extends object>(text: string, params: unknown[] = []) => (await pool.query(text, params)).rows as T[]
// The suite plays the CMS process for its Local API calls, so it holds the key.
// The "attacker" below is every raw SQL statement that does not call sign().
const key = attestationKey()
assert.ok(key, 'ILLAPA_ATTESTATION_KEY_ID and ILLAPA_ATTESTATION_KEY are required (the same pair installed with attestation:key)')
const UNATTESTED = /42501.*attestation|attestation.*42501|Application attestation/
const UNATTESTED_ROUTE = /42501|attested publication/
/** What only the CMS process can do: attest the next decision row of this transaction. */
async function sign<K extends AttestationKind>(client: PoolClient, kind: K, row: AttestedRow<K>, signer: AttestationKey = key!) {
  const { rows: [context] } = await client.query('SELECT instance, tx FROM illapa_attestation_context()')
  const value = attestationValue(signer, kind, context.instance, context.tx, row)
  await client.query(`SELECT set_config('illapa.attestation', $1, true)`, [value])
  return value
}
const presented = (client: PoolClient, value: string) => client.query(`SELECT set_config('illapa.attestation', $1, true)`, [value])
/** Also only the CMS process: attest this transaction for identity and authority writes
 * (users, sessions, memberships, delegations, policies). */
async function signIdentity(client: PoolClient, signer: AttestationKey = key!) {
  const { rows: [context] } = await client.query('SELECT instance, tx FROM illapa_attestation_context()')
  const value = identityAttestationValue(signer, context.instance, context.tx)
  await client.query(`SELECT set_config('illapa.identity_attestation', $1, true)`, [value])
  return value
}
async function signUserWrite(client: PoolClient, actor: number) {
  await signIdentity(client)
  const { rows: [context] } = await client.query('SELECT instance, tx FROM illapa_attestation_context()')
  const value = authorityActorAttestationValue(key!, context.instance, context.tx, actor)
  await client.query(`SELECT set_config('illapa.actor', $1, true), set_config('illapa.authority_actor_attestation', $2, true)`,
    [String(actor), value])
}
/** A committed authentication-service write (lockout fixtures and their reversal). */
const asCMS = (text: string, params: unknown[] = [], actor = identityServiceActor) =>
  attempt(async client => { await signUserWrite(client, actor); return client.query(text, params) }, true)
const UNATTESTED_IDENTITY = /42501.*identity attestation|Application identity attestation required/
const publicGet = (path: string) => fetch(`${rest}/public/v1/${path}`)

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
  const eventRow = (action: string, actor: number, id = target.id, version = '1', policy: number | null = null) => ({ collection: 'declarative-entries',
    document_id: String(id), version_id: version, actor_id: actor, action, policy_id: policy, previous_slug: null, next_slug: null, site_id: a,
    publication_mode: action === 'publish' ? 'reviewed' : null })
  /** The same insert, attested as the CMS would: the authority rules must still refuse what they refuse. */
  const signedEvent = async (client: PoolClient, action: string, actor: number, id = target.id, version = '1', policy: number | null = null) => {
    await sign(client, 'editorial_events', eventRow(action, actor, id, version, policy))
    return client.query(event(action, actor, id, version, policy) + ' RETURNING id')
  }
  await rejects(one(event('publish', publisher.id)), REFUSED, 'publish an unreviewed draft')
  await rejects(one(event('publish', outsider.id)), REFUSED, 'publish as non-member')
  await rejects(one(event('publish', admin.id)), REFUSED, 'publish an unreviewed draft as administrator')
  await rejects(one(event('approve', reviewer.id)), REFUSED, 'approve without submission')
  await rejects(attempt(async client => { await signedEvent(client, 'submit', editor.id); await signedEvent(client, 'approve', editor.id) }), REFUSED, 'self approval')
  await rejects(attempt(async client => { await signedEvent(client, 'submit', editor.id); await signedEvent(client, 'approve', both.id); await signedEvent(client, 'approve', both.id) }), REFUSED, 'double vote')
  await rejects(attempt(async client => { await signedEvent(client, 'submit', editor.id); await signedEvent(client, 'approve', reviewer.id); await signedEvent(client, 'publish', reviewer.id) }), REFUSED, 'reviewer publishes')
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
    await signedEvent(client, 'submit', editor.id, target.id, '1', policy.id as number); await signedEvent(client, 'approve', reviewer.id)
    await signedEvent(client, 'publish', publisher.id)
  }), REFUSED, 'publication below the policy quorum')
  // P1-1: with only the runtime credential, a coherent chain naming real members
  // who hold every role is refused at its first step for lack of attestation.
  const steps = [['submit', editor.id, policy.id as number], ['approve', reviewer.id, null], ['approve', reviewer2.id, null], ['publish', publisher.id, null]] as const
  await rejects(attempt(async client => { for (const [action, actor, chosen] of steps) await client.query(event(action, actor, target.id, '1', chosen)) }), UNATTESTED, 'coherent chain without attestation')
  // After attested predecessors, the unattested publication itself is refused.
  await rejects(attempt(async client => {
    for (const [action, actor, chosen] of steps.slice(0, 3)) await signedEvent(client, action, actor, target.id, '1', chosen)
    await client.query(event('publish', publisher.id))
  }), UNATTESTED, 'unattested publication after a coherent review')
  // Forged, foreign-key, re-targeted and replayed attestations.
  const submitRow = () => eventRow('submit', editor.id, target.id, '1', policy.id as number)
  const submit = event('submit', editor.id, target.id, '1', policy.id as number)
  await rejects(attempt(async client => { await presented(client, `${key!.id}:${'ab'.repeat(32)}`); await client.query(submit) }), UNATTESTED, 'forged MAC')
  await rejects(attempt(async client => { await sign(client, 'editorial_events', submitRow(), { id: key!.id, secret: Buffer.alloc(32, 7) }); await client.query(submit) }), UNATTESTED, 'MAC under another key')
  await rejects(attempt(async client => { await sign(client, 'editorial_events', submitRow(), { id: 'usec-unknown', secret: key!.secret }); await client.query(submit) }), UNATTESTED, 'unknown key id')
  await rejects(attempt(async client => { await sign(client, 'editorial_events', { ...submitRow(), actor_id: both.id }); await client.query(submit) }), UNATTESTED, 'attestation re-targeted to another actor')
  await rejects(attempt(async client => { await sign(client, 'editorial_events', { ...submitRow(), site_id: b }); await client.query(submit) }), UNATTESTED, 'attestation for another site')
  await rejects(attempt(async client => {
    await sign(client, 'editorial_revisions', { collection: 'declarative-entries', document_id: String(target.id), version_id: '1', author_id: editor.id, site_id: a, content_hash: 'a'.repeat(64) })
    await client.query(submit)
  }), UNATTESTED, 'attestation of another kind')
  // A legitimate attestation captured from one transaction is useless in the next one.
  const captured = await attempt(async client => { const value = await sign(client, 'editorial_events', submitRow()); await client.query(submit); return value })
  await rejects(attempt(async client => { await presented(client, captured); await client.query(submit) }), UNATTESTED, 'replayed attestation')
  // ... and used once inside its own transaction.
  await rejects(attempt(async client => {
    await sign(client, 'editorial_events', submitRow()); await client.query(submit)
    await client.query(`SELECT illapa_attestation_context()`)
    await client.query(`INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action) VALUES ('declarative-entries', '${target.id}', '1', ${editor.id}, 'return')`)
  }), UNATTESTED, 'one attestation, two decisions')
  // P1-4: the database assigns the order key; a supplied id is ignored.
  const [{ top }] = await rows<{ top: string }>(`SELECT COALESCE(max(id), 0)::text AS top FROM editorial_events`)
  const ordered = await attempt(async client => {
    await sign(client, 'editorial_events', submitRow())
    return (await client.query(`INSERT INTO editorial_events (id, collection, document_id, version_id, actor_id, action, policy_id)
      VALUES (1, 'declarative-entries', '${target.id}', '1', ${editor.id}, 'submit', ${policy.id}) RETURNING id::text AS id`)).rows[0].id as string
  })
  assert.ok(BigInt(ordered) > BigInt(top), 'a writer cannot choose its place in the ledger')
  for (const sequence of ['editorial_events_id_seq', 'route_events_id_seq', 'media_events_id_seq', 'declarative_exposures_id_seq']) {
    await rejects(one(`SELECT setval('${sequence}', 1)`), DENIED, `reset ${sequence}`)
    await rejects(one(`SELECT nextval('${sequence}')`), DENIED, `consume ${sequence}`)
  }
  // The key and the verifier are out of reach of the runtime role.
  await rejects(one('SELECT secret FROM illapa_vault.attestation_keys'), DENIED, 'read the key')
  await rejects(one(`SELECT illapa_install_attestation_key('usec', repeat('ab', 32))`), DENIED, 'install a key')
  await rejects(one(`SELECT illapa_verify_attestation('editorial_events', ARRAY['x'])`), DENIED, 'call the verifier')
  await rejects(one(`INSERT INTO illapa_attestations (instance, tx, kind, fields, key_id, digest) VALUES ('x', pg_current_xact_id(), 'editorial_events', '{}', 'x', 'x')`), DENIED, 'forge an attestation record')
  // Documented boundary: with the key (the CMS process) the coherent chain passes; rolled back.
  await attempt(async client => { for (const [action, actor, chosen] of steps) await signedEvent(client, action, actor, target.id, '1', chosen) })
  assert.equal((await rows(`SELECT 1 FROM editorial_events WHERE collection = 'declarative-entries' AND document_id = $1 AND action IN ('submit', 'publish')`, [String(target.id)])).length, 0, 'rolled back')

  // Media: no publication without an independent reviewer and the publisher's event.
  const media = (state = 'draft', author = editor.id) => `INSERT INTO media (site_id, rights_holder, license, rights_evidence, revision, state, author_id, manifest)
    VALUES (${a}, 'Fixture', 'CC0', 'Synthetic', gen_random_uuid()::text, '${state}', ${author}, '{}') RETURNING id, revision`
  await rejects(one(media('published')), REFUSED, 'insert published media')
  await rejects(one(media('draft', outsider.id)), REFUSED, 'media by non-editor')
  await rejects(attempt(async client => { const { rows: [m] } = await client.query(media()); await client.query(`UPDATE media SET state = 'published' WHERE id = ${m.id}`) }), REFUSED, 'skip media review')
  await rejects(attempt(async client => { const { rows: [m] } = await client.query(media()); await client.query(`UPDATE media SET state = 'in-review' WHERE id = ${m.id}`)
    await client.query('SET CONSTRAINTS ALL IMMEDIATE') }), REFUSED, 'transition without its event (deferred)')
  const mediaEvent = async (client: PoolClient, m: { id: number; revision: string }, action: string, actor: number, signed = true) => {
    if (signed) await sign(client, 'media_events', { media_id: m.id, revision: m.revision, action, actor_id: actor, site_id: a })
    await client.query(`INSERT INTO media_events (media_id, revision, action, actor_id) VALUES (${m.id}, '${m.revision}', '${action}', ${actor})`)
  }
  await rejects(attempt(async client => {
    const { rows: [m] } = await client.query(media())
    await client.query(`UPDATE media SET state = 'in-review' WHERE id = ${m.id}`)
    await mediaEvent(client, m, 'submit', editor.id)
    await client.query(`UPDATE media SET state = 'approved', reviewer_id = ${editor.id} WHERE id = ${m.id}`)
  }), REFUSED, 'media self review')
  await rejects(attempt(async client => {
    const { rows: [m] } = await client.query(media())
    await client.query(`UPDATE media SET state = 'in-review' WHERE id = ${m.id}`)
    await mediaEvent(client, m, 'submit', editor.id)
    await client.query(`UPDATE media SET state = 'approved', reviewer_id = ${reviewer.id} WHERE id = ${m.id}`)
    await mediaEvent(client, m, 'approve', reviewer.id)
    await client.query(`UPDATE media SET state = 'published' WHERE id = ${m.id}`)
    await mediaEvent(client, m, 'publish', outsider.id, false)
  }), REFUSED, 'media published by non-publisher')
  // P1-1 for media: real members, coherent transitions, no attestation.
  await rejects(attempt(async client => {
    const { rows: [m] } = await client.query(media())
    await client.query(`UPDATE media SET state = 'in-review' WHERE id = ${m.id}`)
    await mediaEvent(client, m, 'submit', editor.id, false)
  }), UNATTESTED, 'unattested media submission')
  await rejects(attempt(async client => {
    const { rows: [m] } = await client.query(media())
    await client.query(`UPDATE media SET state = 'in-review' WHERE id = ${m.id}`)
    await mediaEvent(client, m, 'submit', editor.id)
    await client.query(`UPDATE media SET state = 'approved', reviewer_id = ${reviewer.id} WHERE id = ${m.id}`)
    await mediaEvent(client, m, 'approve', reviewer.id)
    await client.query(`UPDATE media SET state = 'published' WHERE id = ${m.id}`)
    await mediaEvent(client, m, 'publish', publisher.id, false)
  }), UNATTESTED, 'unattested media publication')
  await rejects(attempt(async client => {
    const { rows: [m] } = await client.query(media())
    await client.query(`INSERT INTO media_locales (_parent_id, _locale, title, alt) VALUES (${m.id}, 'en', 't', 'a')`)
    await client.query(`UPDATE media SET state = 'in-review' WHERE id = ${m.id}`)
    await mediaEvent(client, m, 'submit', editor.id)
    await client.query(`INSERT INTO media_locales (_parent_id, _locale, title, alt) VALUES (${m.id}, 'es', 'late', 'late')`)
  }), REFUSED, 'media text added after its draft')

  // Memberships: an attested current administrator other than the grantee is required.
  const membership = (actor: number | null, user: number) => attempt(async client => {
    if (actor !== null) await client.query(`SELECT set_config('illapa.actor', $1, true)`, [String(actor)])
    await client.query(`INSERT INTO site_memberships (user_id, site_id, role, updated_at, created_at) VALUES (${user}, ${a}, 'publisher', now(), now())`)
  })
  await rejects(membership(null, outsider.id), DENIED, 'grant without actor')
  await rejects(membership(editor.id, outsider.id), DENIED, 'unattested actor')
  await rejects(membership(admin.id, admin.id), DENIED, 'unattested self grant')
  await rejects(one(`UPDATE site_memberships SET role = 'publisher' WHERE user_id = ${editor.id}`), DENIED, 'edit a grant without approval')

  // ---------- 4. Last recoverable administrator ----------
  // Every other recoverable administrator, including one inside a lockout window.
  const admins = (await rows<{ id: number }>(`SELECT id FROM users WHERE role = 'administrator' AND id NOT IN ($1, $2)
    AND (lock_until IS NULL OR lock_until <= now() + interval '15 minutes')`, [admin.id, admin2.id])).map(row => row.id)
  // Leave exactly admin and admin2 recoverable, inside rolled-back transactions. These
  // transactions carry the CMS identity attestation: even then the rule holds.
  const onlyTwo = async (client: PoolClient) => {
    await signUserWrite(client, admin.id)
    if (admins.length) await client.query(`UPDATE users SET lock_until = now() + interval '1 hour' WHERE id = ANY($1)`, [admins])
  }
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
  // P1-3: while that lockout runs, the last administrator keeps its protection.
  const lockedLast = async (client: PoolClient) => {
    await onlyTwo(client)
    await client.query(`UPDATE users SET role = 'member' WHERE id = ${admin2.id}`)
    await signUserWrite(client, identityServiceActor)
    await client.query(`UPDATE users SET lock_until = now() + interval '5 minutes', login_attempts = 5 WHERE id = ${admin.id}`)
  }
  for (const [label, statement] of [
    ['demote while locked', `UPDATE users SET role = 'member' WHERE id = ${admin.id}`],
    ['delete while locked', `DELETE FROM users WHERE id = ${admin.id}`],
    ['extend the current lock', `UPDATE users SET lock_until = now() + interval '14 minutes' WHERE id = ${admin.id}`],
    ['lock beyond the window', `UPDATE users SET lock_until = now() + interval '1 day' WHERE id = ${admin.id}`],
  ] as const) await rejects(attempt(async client => { await lockedLast(client); await client.query(statement) }), /last administrator/, `last administrator: ${label}`)
  await attempt(async client => { await lockedLast(client); await client.query(`UPDATE users SET lock_until = now() + interval '1 minute' WHERE id = ${admin.id}`) })
  await attempt(async client => { await lockedLast(client); await client.query(`UPDATE users SET lock_until = NULL, login_attempts = 0 WHERE id = ${admin.id}`) })
  // Concurrent cross-demotion on two connections: exactly one commits.
  {
    const first = await connect(), second = await connect()
    try {
      await first.query('BEGIN'); await onlyTwo(first); await first.query('COMMIT')
      await first.query('BEGIN'); await second.query('BEGIN')
      await signUserWrite(first, admin.id); await signUserWrite(second, admin2.id)
      await first.query(`UPDATE users SET role = 'member' WHERE id = ${admin2.id}`)
      const blockedDemotion = second.query(`UPDATE users SET role = 'member' WHERE id = ${admin.id}`).then(() => 'committed', error => chain(error))
      await new Promise(resolve => setTimeout(resolve, 300))
      await first.query('COMMIT')
      assert.match(await blockedDemotion, /last administrator/, 'the waiting demotion observes the committed one')
      await second.query('ROLLBACK')
    } finally {
      await first.query('ROLLBACK').catch(() => undefined); await second.query('ROLLBACK').catch(() => undefined)
      first.release(); second.release()
      await asCMS('UPDATE users SET role = $2 WHERE id = $1', [admin2.id, 'administrator'], admin.id)
      if (admins.length) await asCMS('UPDATE users SET lock_until = NULL WHERE id = ANY($1)', [admins]).catch(() => undefined)
    }
  }
  // Application: a clear 409 for the last one, through REST and Local API.
  {
    if (admins.length) await asCMS(`UPDATE users SET lock_until = now() + interval '1 hour' WHERE id = ANY($1)`, [admins])
    try {
      await expectStatus(await http('PATCH', `users/${admin2.id}`, admin, { role: 'member' }), 200, 'demote second administrator')
      await expectStatus(await http('PATCH', `users/${admin.id}`, admin, { role: 'member' }), 409, 'REST demotion of the last administrator')
      await expectStatus(await http('DELETE', `users/${admin.id}`, admin), [403, 409], 'REST deletion of the last administrator')
      await rejects(payload.delete({ collection: 'users', id: admin.id, user: admin.user, overrideAccess: false }), /last administrator/, 'Local API deletion')
      await rejects(payload.update({ collection: 'users', id: admin.id, user: admin.user, overrideAccess: false, data: { role: 'member' } }), /last administrator/, 'Local API demotion')
      // Also while it is locked by the authentication lockout.
      await asCMS(`UPDATE users SET lock_until = now() + interval '5 minutes' WHERE id = $1`, [admin.id])
      try {
        await rejects(payload.update({ collection: 'users', id: admin.id, overrideAccess: true, data: { role: 'member' } }), /403/, 'Local API demotion without a current actor')
        await rejects(payload.delete({ collection: 'users', id: admin.id, overrideAccess: true }), /403/, 'Local API deletion without a current actor')
      } finally { await asCMS('UPDATE users SET lock_until = NULL WHERE id = $1', [admin.id]) }
      assert.equal((await rows<{ role: string }>('SELECT role FROM users WHERE id = $1', [admin.id]))[0].role, 'administrator')
    } finally {
      await asCMS(`UPDATE users SET role = 'administrator' WHERE id = $1`, [admin2.id], admin.id)
      if (admins.length) await asCMS('UPDATE users SET lock_until = NULL WHERE id = ANY($1)', [admins])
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
  // Declarative reviews stay independent for administrators.
  const adminDraft = await entry(admin, typeA, 'Administrator draft')
  await expectStatus(await http('GET', `declarative-entries/workflow?id=${own.id}`, admin), 200, 'administrator workflow status')
  await expectStatus(await step(admin, 'submit', adminDraft.id), 200, 'administrator submit')
  await expectStatus(await step(admin, 'approve', adminDraft.id), 403, 'administrator self approval')
  await expectStatus(await step(admin, 'publish', adminDraft.id), 409, 'administrator publish without approval')
  await expectStatus(await http('GET', `editorial/workspace?siteId=${keyA}`, admin), 200, 'administrator workspace')
  // Blocked account: editorial, workspace and media.
  const blockedDraft = await entry(blocked, typeA, 'Before blocking')
  await asCMS(`UPDATE users SET lock_until = now() + interval '1 hour' WHERE id = $1`, [blocked.id])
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
  } finally { await asCMS('UPDATE users SET lock_until = NULL WHERE id = $1', [blocked.id]) }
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
  await assert.rejects(payload.create({ collection: 'policy-delegations', user: delegate.user, overrideAccess: false, data: { siteKey: keyA, user: outsider.id, decision: 'grant' } as never }),
    // The delegate is a member: collection access (isAdministrator) denies before beforeChange runs.
    (error: unknown) => { assert.ok(isForbidden(error), `Local API delegation by delegate: expected Forbidden (403), got ${chain(error)}`); return true })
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
  await asCMS(`UPDATE users SET lock_until = now() + interval '1 hour' WHERE id = $1`, [publisher.id])
  try {
    assert.equal((await asset(publisher)).status, 404, 'blocked account asset')
    await expectStatus(await transition(publisher, 'withdraw'), [401, 403], 'blocked media withdrawal')
  } finally { await asCMS('UPDATE users SET lock_until = NULL WHERE id = $1', [publisher.id]) }

  // ---------- 8. Public routes, relations, sites and order (P1-2, P1-4) ----------
  // A site in the job's PUBLIC_READ_SITE_IDS; reused when the declarative suite created it.
  const publicKey = 'ter42-a'
  let [publicSite] = await rows<{ id: number; status: string }>('SELECT id, status::text AS status FROM sites WHERE site_id = $1', [publicKey])
  if (!publicSite) publicSite = { id: await site(publicKey), status: 'active' }
  const p = publicSite.id
  // The legitimate activation path: an administrator through the CMS (attested).
  if (publicSite.status !== 'active') await payload.update({ collection: 'sites', id: p, user: admin.user, overrideAccess: false, data: { status: 'active' } })
  assert.equal((await rows<{ status: string }>('SELECT status::text AS status FROM sites WHERE id = $1', [p]))[0].status, 'active')
  for (const [whom, role] of [[editor, 'editor'], [reviewer2, 'reviewer'], [publisher, 'publisher']] as const) await grant(whom, p, role)
  const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1,
    direction: null, format: '', indent: 0, children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
  const destination = (pathname: string) => ({ title: 'Security fixture ' + pathname, summary: 'Synthetic, not an offer', body: rich('Synthetic fixture'),
    pathname, seo: { title: 'Security fixture', description: 'Synthetic security fixture', indexIntent: 'noindex' }, geographicDescription: 'Synthetic' })
  type Doc = { id: string; version: string; state: string }
  const command = async (whom: Actor, body: object) => expectStatus(await http('POST', 'destinations/editorial', whom, body), 200, 'editorial command') as Promise<Doc>
  const move = (whom: Actor, action: string, doc: Doc) => command(whom, { action, id: doc.id, expectedVersion: doc.version })
  const livePath = `/usec-${stamp}-live/`, draftPath = `/usec-${stamp}-draft/`
  const created = await command(editor, { action: 'create', siteId: publicKey, content: destination(livePath) })
  await move(editor, 'submit', created); await move(reviewer2, 'approve', created)
  const live = await move(publisher, 'publish', created)
  const content = (pathname: string) => publicGet(`content?siteId=${publicKey}&pathname=${encodeURIComponent(pathname)}`)
  const listing = async () => {
    const response = await publicGet(`listing?siteId=${publicKey}&model=destinations&limit=25`)
    assert.equal(response.status, 200, 'public listing')
    return JSON.stringify(await response.json())
  }
  assert.equal((await content(livePath)).status, 200, 'the attested publication is public')
  assert.ok((await listing()).includes(livePath), 'and listed')
  // A valid revision that is still a draft, with its reserved route.
  const draft = await command(editor, { action: 'create', siteId: publicKey, content: destination(draftPath) })
  const draftRevision = { collection: 'destinations', document_id: draft.id, version_id: draft.version }
  const routeRow = { site_id: p, ...draftRevision, old_pathname: null, pathname: draftPath, actor_id: publisher.id, reviewer_id: reviewer2.id, reason: null, decision: null, note: null,
    publication_mode: 'reviewed', content_hash: null }
  const routeInsert = `INSERT INTO route_events (site_id, collection, document_id, version_id, pathname, actor_id, reviewer_id)
    VALUES (${p}, 'destinations', '${draft.id}', '${draft.version}', '${draftPath}', ${publisher.id}, ${reviewer2.id})`
  await rejects(one(`UPDATE route_claims SET state = 'published' WHERE site_id = ${p} AND pathname = '${draftPath}'`), UNATTESTED_ROUTE, 'publish a reserved claim')
  await rejects(one(`INSERT INTO route_claims (site_id, pathname, collection, document_id, state) VALUES (${p}, '/usec-${stamp}-forged/', 'destinations', '${draft.id}', 'published')`), UNATTESTED_ROUTE, 'insert a published claim')
  await rejects(one(routeInsert), UNATTESTED, 'unattested route event')
  // Even an attested route event needs the attested editorial publication of that revision.
  // (Checked at commit: SET CONSTRAINTS ALL IMMEDIATE runs it inside the rolled-back attempt.)
  await rejects(attempt(async client => { await sign(client, 'route_events', routeRow); await client.query(routeInsert); await client.query('SET CONSTRAINTS ALL IMMEDIATE') }),
    /42501|attested editorial publication/, 'route event without its publication')
  await rejects(attempt(async client => {
    for (const [action, actor] of [['submit', editor.id], ['approve', reviewer2.id], ['publish', publisher.id]] as const) {
      await client.query(`INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action) VALUES ('destinations', '${draft.id}', '${draft.version}', ${actor}, '${action}')`)
    }
  }), UNATTESTED, 'unattested review chain of the draft')
  // Published claims, relations and native snapshots of the live page.
  await rejects(one(`DELETE FROM route_claims WHERE site_id = ${p} AND pathname = '${livePath}'`), UNATTESTED_ROUTE, 'remove a published claim')
  await rejects(one(`UPDATE route_claims SET pathname = '${draftPath}x' WHERE site_id = ${p} AND pathname = '${livePath}'`), UNATTESTED_ROUTE, 'move a published claim')
  await rejects(one(`UPDATE route_claims SET document_id = '${draft.id}' WHERE site_id = ${p} AND pathname = '${livePath}'`), UNATTESTED_ROUTE, 'swap the document of a published claim')
  await rejects(attempt(async client => { await client.query(`INSERT INTO content_links (collection, document_id, slot, target_collection, target_id, field_path)
    VALUES ('destinations', '${live.id}', 'published', 'destinations', '${draft.id}', 'destinations')`); await client.query('SET CONSTRAINTS ALL IMMEDIATE') }),
  /42501|attested publication/, 'forge a published relation')
  await rejects(one(`INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash)
    VALUES ('destinations', '${draft.id}', '999999', ${editor.id}, ${p}, repeat('b', 64))`), UNATTESTED, 'unattested revision evidence')
  assert.equal((await content(draftPath)).status, 404, 'the draft is not served')
  assert.ok(!(await listing()).includes(draftPath), 'nor listed')
  assert.equal((await content(livePath)).status, 200, 'the live page is intact')
  // Native versions are writable but fingerprinted: a changed snapshot fails closed.
  await pool.query(`UPDATE _destinations_v SET version_title = 'Tampered' WHERE id = $1`, [Number(live.version)])
  try { assert.equal((await content(livePath)).status, 503, 'tampered native version fails closed') }
  finally { await pool.query(`UPDATE _destinations_v SET version_title = $2 WHERE id = $1`, [Number(live.version), 'Security fixture ' + livePath]) }
  assert.equal((await content(livePath)).status, 200, 'restored')
  // Sites: activation is a decision; the public key is immutable.
  await rejects(attempt(async client => {
    await client.query(`UPDATE sites SET status = 'archived' WHERE id = ${p}`)
    await client.query(`UPDATE sites SET status = 'active' WHERE id = ${p}`)
  }), UNATTESTED, 'reverse an archival by SQL')
  await one(`UPDATE sites SET name = name || ' ', status = 'active' WHERE id = ${b}`) // an active site's other fields stay editable
  await rejects(one(`UPDATE sites SET site_id = '${keyB}x' WHERE id = ${b}`), /immutable/, 'rename the public site key')
  await rejects(one(`INSERT INTO sites (site_id, name, primary_locale, market, status, updated_at, created_at) VALUES ('usec-forged-${stamp}', 'x', 'en', 'global', 'active', now(), now())`), UNATTESTED, 'create an active site by SQL')
  // P1-4: a confirmed withdrawal prevails over any later SQL write.
  const recordType = (await expectStatus(await http('POST', 'declarative-definitions', admin, { site: p, key: `usec${stamp}`, version: 1, label: 'Guide',
    attributes: [{ key: 'title', label: 'Title', type: 'text', required: true, isPublic: true }] }), 201, 'public type')).doc.id as number
  await expectStatus(await http('POST', 'declarative-exposures', admin2, { definition: recordType, decision: 'enable', reason: 'Security fixture' }), 201, 'expose')
  const record = await entry(editor, recordType, 'Withdrawn guide')
  for (const [whom, action] of [[editor, 'submit'], [reviewer2, 'approve'], [publisher, 'publish']] as const) await expectStatus(await step(whom, action, record.id), 200, action)
  const recordPath = `record?siteId=${publicKey}&type=usec${stamp}&id=${record.id}`
  assert.equal((await publicGet(recordPath)).status, 200, 'published record')
  await expectStatus(await step(publisher, 'withdraw', record.id), 200, 'withdraw')
  assert.equal((await publicGet(recordPath)).status, 404, 'withdrawn record')
  const [withdrawal] = await rows<{ id: string; version_id: string }>(`SELECT id::text AS id, version_id FROM editorial_events
    WHERE collection = 'declarative-entries' AND document_id = $1 ORDER BY id DESC LIMIT 1`, [String(record.id)])
  const republish = (id: string) => `INSERT INTO editorial_events (id, collection, document_id, version_id, actor_id, action)
    VALUES (${id}, 'declarative-entries', '${record.id}', '${withdrawal.version_id}', ${publisher.id}, 'publish')`
  await rejects(one(republish(String(BigInt(withdrawal.id) - 1n))), /42501|23514/, 'republish ordered before the withdrawal')
  await rejects(one(`INSERT INTO declarative_exposures (id, definition_id, site_id, actor_id, decision, reason, updated_at, created_at)
    VALUES (1, ${recordType}, ${p}, ${admin2.id}, 'enable', 'reorder', now(), now())`), /42501|23514/, 'exposure decision ordered by its writer')
  assert.equal((await publicGet(recordPath)).status, 404, 'the confirmed withdrawal prevails')

  // ---------- 10. Identity chain with the runtime credential alone (TER-34 P1) ----------
  // The thief: its own pool on DATABASE_URL (illapa_app), never through Payload and
  // without the attestation key. It replays the chain the independent review
  // reproduced: accounts and memberships by SQL, sign in through the CMS, publish,
  // read anonymously. `signed` adds the CMS identity attestation to the same SQL:
  // the positive control showing those writes are exactly what the chain needs.
  {
    const { pg: driver } = payload.db as unknown as { pg: { Pool: new (options: { connectionString: string; max: number }) => Pool } }
    const thief = new driver.Pool({ connectionString: process.env.DATABASE_URL!, max: 2 })
    const steal = async <T>(statements: (client: PoolClient) => Promise<T>, commit = false): Promise<T> => {
      const client = await thief.connect() as unknown as PoolClient
      try {
        await client.query('BEGIN')
        const result = await statements(client)
        await client.query(commit ? 'COMMIT' : 'ROLLBACK')
        return result
      } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error } finally { client.release() }
    }
    const stolen = (text: string, params: unknown[] = []) => steal(client => client.query(text, params))
    try {
      const [who] = (await thief.query('SELECT current_user AS user')).rows as { user: string }[]
      assert.equal(who.user, 'illapa_app', 'the thief holds only the runtime credential')
      // A password the thief knows, in a format Payload accepts (PBKDF2-SHA256, its legacy parameters).
      const planted = 'usec-planted-password-20-plus'
      const plantedSalt = randomBytes(32).toString('hex')
      const plantedHash = pbkdf2Sync(planted, plantedSalt, 25000, 512, 'sha256').toString('hex')
      const signIn = (email: string, secret: string) => http('POST', 'users/login', undefined, { email, password: secret })
      const roles = ['editor', 'reviewer', 'publisher'] as const
      const forgedEmail = (label: string, role: string) => `usec-forged-${label}-${role}-${stamp}@example.test`
      const published = async () => (await rows<{ total: number }>(`SELECT count(*)::integer AS total FROM editorial_events WHERE action = 'publish'`))[0].total

      const identityChain = async (label: string, signed: boolean) => {
        // 1-2. Three accounts and their memberships on the public site, naming a real current administrator.
        const ids = await steal(async client => {
          if (signed) await signUserWrite(client, admin.id)
          const made: number[] = []
          for (const role of roles) made.push((await client.query(`INSERT INTO users (email, role, hash, salt, login_attempts, updated_at, created_at)
            VALUES ($1, 'member', $2, $3, 0, now(), now()) RETURNING id`, [forgedEmail(label, role), plantedHash, plantedSalt])).rows[0].id)
          return made
        }, true)
        // Positive control uses the guarded Local API to assign the fixture grants.
        for (const [index, role] of roles.entries()) await payload.create({ collection: 'site-memberships',
          user: admin.user, overrideAccess: false, data: { user: ids[index], site: p, role } })
        // 3. Sign in through the CMS with the planted password.
        const actors: Actor[] = []
        for (const [index, role] of roles.entries()) {
          const body = await expectStatus(await signIn(forgedEmail(label, role), planted), 200, `forged ${role} signs in`)
          actors.push({ user: { id: ids[index], collection: 'users' } as TypedUser, token: body.token, id: ids[index] })
        }
        // 4. Publish through the authorized flow, then 5. read it anonymously.
        const forged = await entry(actors[0], recordType, `Forged ${label}`)
        for (const [index, action] of (['submit', 'approve', 'publish'] as const).entries()) await expectStatus(await step(actors[index], action, forged.id), 200, `forged ${action}`)
        return publicGet(`record?siteId=${publicKey}&type=usec${stamp}&id=${forged.id}`)
      }

      // Positive control: the CMS attests its administrator on account writes.
      assert.equal((await identityChain('control', true)).status, 200, 'positive control: the signed chain reaches the anonymous public read')

      // The runtime credential alone: the chain stops at its first write, and so does every variant.
      const before = await published()
      await rejects(identityChain('thief', false), UNATTESTED_IDENTITY, 'accounts by SQL without the CMS')
      for (const role of roles) await expectStatus(await signIn(forgedEmail('thief', role), planted), 401, `no forged ${role} account`)
      const grant = (whom: number, role: string) => steal(async client => {
        await client.query(`SELECT set_config('illapa.actor', $1, true)`, [String(admin.id)])
        await client.query(`INSERT INTO site_memberships (user_id, site_id, role, updated_at, created_at) VALUES ($1, $2, $3, now(), now())`, [whom, p, role])
      })
      for (const role of roles) await rejects(grant(outsider.id, role), /42501.*attestation|Application actor attestation required/, `grant ${role} to a real account naming a real administrator`)
      // Taking over existing accounts.
      await rejects(stolen('UPDATE users SET hash = $2, salt = $3 WHERE id = $1', [outsider.id, plantedHash, plantedSalt]), UNATTESTED_IDENTITY, 'replace a password hash')
      await expectStatus(await signIn(String(outsider.user.email), planted), 401, 'the planted password does not sign in')
      await rejects(stolen(`UPDATE users SET role = 'administrator' WHERE id = $1`, [outsider.id]), UNATTESTED_IDENTITY, 'promote to administrator')
      await rejects(stolen('UPDATE users SET email = $2 WHERE id = $1', [admin.id, `usec-thief-${stamp}@example.test`]), UNATTESTED_IDENTITY, 'redirect an administrator email')
      const token = randomBytes(20).toString('hex')
      await rejects(stolen(`UPDATE users SET reset_password_token = $2, reset_password_expiration = now() + interval '1 hour' WHERE id = $1`, [admin.id, token]),
        UNATTESTED_IDENTITY, 'plant a reset token')
      const reset = await http('POST', 'users/reset-password', undefined, { token, password: planted })
      assert.notEqual(reset.status, 200, 'the planted reset token is unknown'); await reset.text()
      await rejects(stolen(`INSERT INTO users_sessions (_order, _parent_id, id, created_at, expires_at) VALUES (99, $1, $2, now(), now() + interval '1 day')`,
        [admin.id, `usec-forged-${stamp}`]), UNATTESTED_IDENTITY, 'add a session')
      await asCMS(`UPDATE users SET lock_until = now() + interval '1 hour', login_attempts = 5 WHERE id = $1`, [blocked.id])
      try { await rejects(stolen('UPDATE users SET lock_until = NULL, login_attempts = 0 WHERE id = $1', [blocked.id]), UNATTESTED_IDENTITY, 'unlock an account') }
      finally { await asCMS('UPDATE users SET lock_until = NULL, login_attempts = 0 WHERE id = $1', [blocked.id]) }
      // Governance grants.
      await rejects(stolen(`INSERT INTO policy_delegations (site_key, user_id, decision, actor, updated_at, created_at) VALUES ($1, $2, 'grant', $3, now(), now())`,
        [publicKey, outsider.id, admin.id]), UNATTESTED_IDENTITY, 'delegate policy authority')
      const [{ next }] = await rows<{ next: number }>(`SELECT COALESCE(max(revision), 0)::integer + 1 AS next FROM editorial_policies WHERE site_key = $1 AND model = 'declarative-entries'`, [publicKey])
      await rejects(stolen(`INSERT INTO editorial_policies (site_key, model, revision, reviewers, actor, updated_at, created_at) VALUES ($1, 'declarative-entries', $2, 1, $3, now(), now())`,
        [publicKey, next, admin.id]), UNATTESTED_IDENTITY, 'issue a weaker policy')
      // Removal (sign-out of everyone, revocations without audit by the CMS).
      await rejects(stolen('DELETE FROM users_sessions WHERE _parent_id = $1', [admin.id]), UNATTESTED_IDENTITY, 'delete sessions')
      await rejects(steal(async client => {
        await client.query(`SELECT set_config('illapa.actor', $1, true)`, [String(admin.id)])
        const { rows: removed } = await client.query('DELETE FROM site_memberships WHERE id = $1 RETURNING id', [grants[`${editor.id}:editor`]])
        assert.equal(removed.length, 1, 'the grant exists')
      }), /42501.*attestation|Application actor attestation required/, 'revoke a membership naming a real administrator')
      await rejects(stolen('DELETE FROM users WHERE id = $1', [outsider.id]), UNATTESTED_IDENTITY, 'delete an account')
      // Captured, foreign, malformed or cross-kind attestations do not help.
      const captured = await steal(client => signIdentity(client))
      const forgedRow = (label: string) => [`usec-replay-${label}-${stamp}@example.test`, plantedHash, plantedSalt]
      const insertAccount = `INSERT INTO users (email, role, hash, salt, login_attempts, updated_at, created_at) VALUES ($1, 'member', $2, $3, 0, now(), now())`
      await rejects(steal(async client => {
        await client.query(`SELECT set_config('illapa.identity_attestation', $1, true)`, [captured])
        await client.query(insertAccount, forgedRow('replayed'))
      }), UNATTESTED_IDENTITY, 'replay of an identity attestation of another transaction')
      const foreign = { id: key!.id, secret: randomBytes(32) }
      await rejects(steal(async client => { await signIdentity(client, foreign); await client.query(insertAccount, forgedRow('foreign')) }), UNATTESTED_IDENTITY, 'same key id, another secret')
      await rejects(steal(async client => { await signIdentity(client, { id: 'usec-unknown', secret: key!.secret }); await client.query(insertAccount, forgedRow('unknown')) }),
        UNATTESTED_IDENTITY, 'unknown key id')
      await rejects(steal(async client => {
        await client.query(`SELECT set_config('illapa.identity_attestation', $1, true)`, [`${key!.id}:${'0'.repeat(64)}`])
        await client.query(insertAccount, forgedRow('zero'))
      }), UNATTESTED_IDENTITY, 'malformed digest')
      // A decision attestation does not authorize identity writes, nor the reverse.
      await rejects(steal(async client => {
        const value = await sign(client, 'sites', { site_key: `usec-cross-${stamp}`, actor_id: null })
        await client.query(`SELECT set_config('illapa.identity_attestation', $1, true)`, [value])
        await client.query(insertAccount, forgedRow('cross'))
      }), UNATTESTED_IDENTITY, 'a decision attestation as identity attestation')
      await rejects(steal(async client => {
        await presented(client, await signIdentity(client))
        await client.query(`INSERT INTO sites (site_id, name, primary_locale, market, status, updated_at, created_at) VALUES ($1, 'x', 'en', 'global', 'active', now(), now())`, [`usec-cross-${stamp}`])
      }), UNATTESTED, 'an identity attestation as decision attestation')
      // Nothing was published and the draft the thief wanted stays private.
      const wanted = await entry(editor, recordType, 'Wanted by the thief')
      assert.equal(await published(), before, 'no publication was made')
      assert.equal((await publicGet(`record?siteId=${publicKey}&type=usec${stamp}&id=${wanted.id}`)).status, 404, 'the draft stays private')
      assert.equal((await rows('SELECT 1 FROM users WHERE email LIKE $1', [`usec-%thief%${stamp}%`])).length, 0, 'no thief account exists')
    } finally { await thief.end() }
  }

  // ---------- 10b. Legitimate identity flows through the CMS, as illapa_app ----------
  {
    const victim = await person('lockout')
    const email = String(victim.user.email)
    const signIn = (secret: string) => http('POST', 'users/login', undefined, { email, password: secret })
    // Failed attempts (written by Payload outside the request transaction) lock the account.
    for (let attemptNumber = 0; attemptNumber < 5; attemptNumber++) await expectStatus(await signIn('wrong-password-for-the-lockout'), 401, 'wrong password')
    const [locked] = await rows<{ attempts: number; locked: boolean }>(`SELECT login_attempts AS attempts, lock_until > now() AS locked FROM users WHERE id = $1`, [victim.id])
    assert.equal(locked.locked, true, 'the lockout was written')
    await expectStatus(await signIn(password), 401, 'locked account cannot sign in')
    await expectStatus(await http('POST', 'users/unlock', admin, { email }), 200, 'administrator unlocks')
    victim.token = (await expectStatus(await signIn(password), 200, 'sign in after unlock')).token
    // Refresh and logout rewrite the sessions.
    victim.token = (await expectStatus(await http('POST', 'users/refresh-token', victim), 200, 'refresh')).refreshedToken
    await expectStatus(await http('POST', 'users/logout', victim), 200, 'logout')
    const me = await expectStatus(await http('GET', 'users/me', victim), 200, 'me after logout')
    assert.equal(me.user, null, 'the session was revoked')
    // Password recovery: the throttling reservation, the token and the new hash.
    await expectStatus(await http('POST', 'users/forgot-password', undefined, { email }), 200, 'forgot password')
    const [{ token }] = await rows<{ token: string }>('SELECT reset_password_token AS token FROM users WHERE id = $1', [victim.id])
    assert.ok(token, 'the reset token was written')
    const renewed = 'usec-renewed-password-20-plus'
    await expectStatus(await http('POST', 'users/reset-password', undefined, { token, password: renewed }), 200, 'reset password')
    await expectStatus(await signIn(renewed), 200, 'sign in with the new password')
    await expectStatus(await signIn(password), 401, 'the old password is gone')
    // The CMS without its key refuses identity writes (503) and writes nothing.
    const saved = { id: process.env.ILLAPA_ATTESTATION_KEY_ID, secret: process.env.ILLAPA_ATTESTATION_KEY }
    delete process.env.ILLAPA_ATTESTATION_KEY_ID; delete process.env.ILLAPA_ATTESTATION_KEY
    try {
      await rejects(payload.update({ collection: 'users', id: victim.id, user: admin.user, overrideAccess: false, data: { lockUntil: null } }), /attestation key unavailable/, 'Local API update without key')
      await rejects(payload.create({ collection: 'site-memberships', user: admin.user, overrideAccess: false, data: { user: victim.id, site: a, role: 'editor' } }),
        /attestation key unavailable/, 'Local API grant without key')
    } finally { process.env.ILLAPA_ATTESTATION_KEY_ID = saved.id; process.env.ILLAPA_ATTESTATION_KEY = saved.secret }
    assert.equal((await rows('SELECT 1 FROM site_memberships WHERE user_id = $1', [victim.id])).length, 0, 'no grant was written')
  }

  // ---------- 9. Read-only role ----------
  const { pg } = payload.db as unknown as { pg: { Pool: new (options: { connectionString: string; max: number }) => Pool } }
  const reader = new pg.Pool({ connectionString: readonlyURL, max: 1 })
  try {
    const [count] = (await reader.query('SELECT count(*)::integer AS total FROM editorial_events')).rows
    assert.ok(count.total > 0, 'the read role can audit')
    await rejects(reader.query(`UPDATE sites SET name = name`), /25006|read-only|42501|permission/i, 'read role cannot write')
    await rejects(reader.query(`INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action) VALUES ('x', '1', '1', 1, 'create')`), /25006|read-only|42501|permission/i, 'read role cannot append')
  } finally { await reader.end() }

  console.log('U-SEC: runtime role, attestation (forged, foreign, replayed, re-targeted), ledger, media, memberships, last recoverable administrator, REST/Local API negatives, TER-44 rounds, public routes, withdrawal order, identity chain and identity flows passed')
} finally {
  await payload.destroy()
}
