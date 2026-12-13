/** TER-42: REST + Local API + PostgreSQL negatives against a real server.
 * Run on an empty, migrated, disposable `illapa_ter42_test` database with
 * CMS_TEST_REST_URL set: `payload run test/declarative.integration.ts`.
 */
import assert from 'node:assert/strict'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, getPayload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { signDeclarativeFixture } from './declarative-actor-fixture'

if (new URL(process.env.DATABASE_URL || '').pathname !== '/illapa_ter42_test') throw new Error('Dedicated disposable TER-42 database required')
const rest = process.env.CMS_TEST_REST_URL
assert.ok(rest, 'REST integration is mandatory; start the built CMS and set CMS_TEST_REST_URL')
const payload = await getPayload({ config })
const password = 'ter42-disposable-password-20-plus'
const definitions = 'declarative-definitions' as const
const entries = 'declarative-entries' as const
type Doc = { id: number; site: number; revision: number; version: number; definition: number; values: Record<string, unknown> }
type Actor = { user: TypedUser; token: string }

const http = (method: string, path: string, actor?: Actor, body?: unknown, headers: Record<string, string> = {}) => fetch(`${rest}/api/${path}`, {
  method, headers: { 'content-type': 'application/json', ...(actor ? { authorization: 'JWT ' + actor.token } : {}), ...headers },
  ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
})
async function expectStatus(response: Response, status: number | number[], label: string) {
  const text = await response.text()
  assert.ok([status].flat().includes(response.status), `${label}: expected ${status}, got ${response.status} ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : undefined
}
const query = async <T extends object>(text: string, params: unknown[] = []) => (await payload.db.pool.query(text, params)).rows as T[]
const count = async (table: string) => Number((await query<{ total: string }>(`SELECT count(*) AS total FROM ${table}`))[0].total)
const ledger = async () => ({ definitions: await count('declarative_definitions'), attributes: await count('declarative_definitions_attributes'),
  entries: await count('declarative_entries'), events: await count('declarative_events') })
/** Run statements in one raw transaction, optionally attesting an actor. */
async function raw(actor: number | undefined, ...statements: string[]) {
  const client = await payload.db.pool.connect()
  try {
    await client.query('BEGIN')
    if (actor !== undefined) await signDeclarativeFixture(client, actor)
    for (const statement of statements) await client.query(statement)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { client.release() }
}
const sqlRejects = (promise: Promise<unknown>, pattern: RegExp, label: string) => assert.rejects(promise, (error: unknown) => {
  // Drizzle wraps the driver error; the constraint text is on the cause chain.
  let current = error as { message?: string; code?: string; cause?: unknown } | undefined
  const seen: string[] = []
  while (current) { seen.push(`${current.code ?? ''} ${current.message ?? ''}`); current = current.cause as typeof current }
  assert.match(seen.join(' | '), pattern, label)
  return true
})
const schemaFingerprint = () => query(`SELECT
  (SELECT md5(string_agg(table_name||'.'||column_name||':'||udt_name, ',' ORDER BY table_name, column_name)) FROM information_schema.columns WHERE table_schema='public') AS columns,
  (SELECT md5(string_agg(indexdef, ',' ORDER BY indexname)) FROM pg_indexes WHERE schemaname='public') AS indexes,
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public') AS relations,
  (SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public') AS types,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') AS functions,
  (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal) AS triggers`)

try {
  assert.equal((await payload.count({ collection: 'users' })).totalDocs, 0, 'requires disposable empty DB')
  const login = async (user: { email: string }) => (await expectStatus(await http('POST', 'users/login', undefined, { email: user.email, password }), 200, 'login')).token as string
  const initial = await provisionAdministrator(payload, 'ter42-admin@example.test', password)
  const admin: Actor = { user: { ...initial, collection: 'users' }, token: await login(initial) }
  const member = async (name: string): Promise<Actor> => {
    const user = await payload.create({ collection: 'users', user: admin.user, overrideAccess: false, data: { email: `ter42-${name}@example.test`, password, role: 'member' } })
    return { user: { ...user, collection: 'users' }, token: await login(user) }
  }
  const editor = await member('editor'), reviewer = await member('reviewer'), foreign = await member('foreign'), outsider = await member('outsider')
  const site = (siteId: string, status: 'draft' | 'active') => payload.create({ collection: 'sites', user: admin.user, overrideAccess: false,
    data: { siteId, name: siteId, primaryLocale: 'en', market: 'global', status } })
  const a = await site('ter42-a', 'draft'), b = await site('ter42-b', 'active')
  const grant = (actor: Actor, siteID: number, role: 'editor' | 'reviewer') => payload.create({ collection: 'site-memberships', user: admin.user, overrideAccess: false,
    data: { user: actor.user.id as number, site: siteID, role } })
  const editorGrant = await grant(editor, a.id, 'editor')
  await grant(reviewer, a.id, 'reviewer'); await grant(foreign, b.id, 'editor')
  const baseline = await schemaFingerprint()

  // ---------- Definitions ----------
  const attributes = [
    { key: 'title', label: 'Title', type: 'text', required: true, maxLength: 40 },
    { key: 'days', label: 'Days', type: 'integer', min: 1, max: 30 },
    { key: 'since', label: 'Since', type: 'date' },
    { key: 'level', label: 'Level', type: 'select', options: 'easy\nhard' },
  ] as const
  const definition = (version: number, extra: object = {}) => ({ site: a.id, key: 'trail', version, label: 'Trail', attributes, ...extra })
  const nobody = [undefined, editor, reviewer, foreign, outsider]
  for (const actor of nobody) {
    await expectStatus(await http('POST', definitions, actor, definition(1)), 403, 'non-admin definition REST')
    for (const overrideAccess of [false, true]) {
      await assert.rejects(() => payload.create({ collection: definitions, user: actor?.user, overrideAccess, data: definition(1) as never }))
    }
  }
  await assert.rejects(() => payload.create({ collection: definitions, data: definition(1) as never }), /Authentication required/)
  await assert.rejects(async () => payload.create({ collection: definitions, user: admin.user, disableTransaction: true, data: definition(1) as never }), /transaction required/i)
  for (const [label, body] of [
    ['top-level hooks', definition(1, { hooks: { beforeChange: 'process.exit()' } })],
    ['top-level sql', definition(1, { sql: 'DROP TABLE users' })],
    ['client id', definition(1, { slug: 'x' })],
    ['field validate', definition(1, { attributes: [{ ...attributes[0], validate: '() => true' }] })],
    ['field default', definition(1, { attributes: [{ ...attributes[0], defaultValue: 'x' }] })],
    ['unsupported type', definition(1, { attributes: [{ key: 'raw', label: 'Raw', type: 'json' }] })],
    ['relationship type', definition(1, { attributes: [{ key: 'ref', label: 'Ref', type: 'relationship' }] })],
    ['reserved key', definition(1, { attributes: [{ ...attributes[0], key: 'constructor' }] })],
    ['duplicate key', definition(1, { attributes: [attributes[0], attributes[0]] })],
    ['empty fields', definition(1, { attributes: [] })],
    ['bad key', definition(1, { key: "trail'; --" })],
    ['bad label', definition(1, { label: '' })],
    ['missing site', definition(1, { site: undefined })],
  ] as const) await expectStatus(await http('POST', definitions, admin, body), 400, label)
  await expectStatus(await http('POST', definitions, admin, definition(1, { site: 999999 })), 403, 'unknown site')
  for (const version of [0, 2, undefined, '1']) await expectStatus(await http('POST', definitions, admin, definition(version as number)), 409, 'bad version ' + version)
  await expectStatus(await http('POST', definitions, admin, definition(1), { origin: 'https://untrusted.example' }), 403, 'cross origin definition')
  assert.deepEqual(await ledger(), { definitions: 0, attributes: 0, entries: 0, events: 0 }, 'rejected writes leave nothing')

  // A client-chosen id must not claim a row identity.
  const v1 = (await expectStatus(await http('POST', definitions, admin, definition(1, { id: 5000 })), 201, 'create v1')).doc as Doc
  assert.notEqual(v1.id, 5000)
  assert.equal(v1.version, 1)
  const other = (await payload.create({ collection: definitions, user: admin.user, overrideAccess: false,
    data: definition(1, { key: 'lodge', label: 'Lodge', attributes: [{ key: 'name', label: 'Name', type: 'text', required: true }] }) as never })) as unknown as Doc
  const foreignType = (await expectStatus(await http('POST', definitions, admin, definition(1, { site: b.id })), 201, 'same key on another site')).doc as Doc

  // Immutable through every application path.
  for (const actor of [admin, editor, undefined]) {
    await expectStatus(await http('PATCH', `${definitions}/${v1.id}`, actor, { label: 'Changed' }), 403, 'patch definition')
    await expectStatus(await http('DELETE', `${definitions}/${v1.id}`, actor), 403, 'delete definition')
  }
  await expectStatus(await http('PATCH', `${definitions}?where[id][equals]=${v1.id}`, admin, { label: 'Bulk' }), [400, 403], 'bulk definition patch')
  await expectStatus(await http('DELETE', `${definitions}?where[id][equals]=${v1.id}`, admin), [400, 403], 'bulk definition delete')
  await expectStatus(await http('POST', `${definitions}/${v1.id}/duplicate`, admin, definition(2)), [400, 403, 404, 405], 'duplicate definition')
  await assert.rejects(() => payload.update({ collection: definitions, id: v1.id, user: admin.user, data: { label: 'Local' } }), /immutable/)
  await assert.rejects(() => payload.delete({ collection: definitions, id: v1.id, user: admin.user }), /cannot be removed/)
  await assert.rejects(() => payload.duplicate({ collection: definitions, id: v1.id, user: admin.user }))

  // Definition reads are site isolated; administrators manage the catalogue.
  const ids = async (actor: Actor, collection: string) => ((await expectStatus(await http('GET', `${collection}?limit=100`, actor), 200, 'list ' + collection)).docs as Doc[]).map(doc => doc.id).sort((x, y) => x - y)
  assert.deepEqual(await ids(editor, definitions), [v1.id, other.id])
  assert.deepEqual(await ids(reviewer, definitions), [v1.id, other.id])
  assert.deepEqual(await ids(foreign, definitions), [foreignType.id])
  assert.deepEqual(await ids(admin, definitions), [v1.id, other.id, foreignType.id])
  await expectStatus(await http('GET', definitions, outsider), 403, 'outsider list')
  await expectStatus(await http('GET', definitions), 403, 'anonymous list')
  await expectStatus(await http('GET', `${definitions}/${v1.id}`, foreign), 404, 'foreign definition by id')
  await assert.rejects(() => payload.find({ collection: definitions }), 'server reads without identity are denied by default')
  await assert.rejects(() => payload.findByID({ collection: definitions, id: v1.id, user: foreign.user }))
  await assert.rejects(() => payload.findDistinct({ collection: definitions, field: 'key' }), 'distinct reads are denied without identity')
  assert.equal((await payload.findDistinct({ collection: definitions, field: 'key', user: foreign.user })).totalDocs, 1)

  // ---------- Entries ----------
  const values = { title: 'Salkantay', days: 5, since: '2026-11-25', level: 'hard' }
  const entry = (extra: object = {}) => ({ definition: v1.id, values, ...extra })
  const before = await ledger()
  for (const actor of [undefined, reviewer, foreign, outsider]) {
    await expectStatus(await http('POST', entries, actor, entry()), 403, 'unauthorized entry REST')
    for (const overrideAccess of [false, true]) {
      await assert.rejects(() => payload.create({ collection: entries, user: actor?.user, overrideAccess, data: entry() as never }))
    }
  }
  // Foreign and missing types are indistinguishable, whatever else is wrong.
  const missing = await expectStatus(await http('POST', entries, editor, entry({ definition: 999999 })), 403, 'missing type')
  const stranger = await expectStatus(await http('POST', entries, editor, entry({ definition: foreignType.id, bogus: 1 })), 403, 'foreign type')
  assert.deepEqual(stranger, missing)
  for (const [label, body] of [
    ['unknown value', entry({ values: { ...values, extra: 1 } })],
    ['missing required', entry({ values: { days: 1 } })],
    ['null value', entry({ values: { ...values, days: null } })],
    ['string integer', entry({ values: { ...values, days: '5' } })],
    ['integer range', entry({ values: { ...values, days: 31 } })],
    ['bad date', entry({ values: { ...values, since: '2026-02-30' } })],
    ['bad option', entry({ values: { ...values, level: 'medium' } })],
    ['long text', entry({ values: { ...values, title: 'x'.repeat(41) } })],
    ['NUL', entry({ values: { ...values, title: 'a\u0000' } })],
    ['string values', entry({ values: JSON.stringify(values) })],
    ['array values', entry({ values: [values] })],
    ['no values', { definition: v1.id }],
    ['prototype', `{"definition":${v1.id},"values":{"title":"x","__proto__":{"days":1}}}`],
    ['client revision', entry({ revision: 1 })],
    ['unknown property', entry({ _status: 'published' })],
    ['site mismatch', entry({ site: b.id })],
  ] as const) await expectStatus(await http('POST', entries, editor, body), 400, label)
  await expectStatus(await http('POST', entries, editor, entry(), { origin: 'https://untrusted.example' }), 403, 'cross origin entry')
  assert.deepEqual(await ledger(), before)

  const first = (await expectStatus(await http('POST', entries, editor, entry(), { origin: rest, }), 201, 'create entry')).doc as Doc
  assert.equal(first.revision, 1)
  assert.deepEqual(first.values, values)
  assert.equal((await query<{ site_id: number }>('SELECT site_id FROM declarative_entries WHERE id=$1', [first.id]))[0].site_id, a.id)
  const foreignEntry = (await payload.create({ collection: entries, user: foreign.user, overrideAccess: false, data: { definition: foreignType.id, values: { title: 'Other' } } as never })) as unknown as Doc
  const local = (await payload.create({ collection: entries, user: editor.user, overrideAccess: false, data: entry() as never })) as unknown as Doc

  // Private: isolated by site, with implicit global administrator authority.
  assert.deepEqual(await ids(editor, entries), [first.id, local.id])
  assert.deepEqual(await ids(reviewer, entries), [first.id, local.id])
  assert.deepEqual(await ids(foreign, entries), [foreignEntry.id])
  assert.deepEqual(await ids(admin, entries), [first.id, foreignEntry.id, local.id])
  for (const actor of [undefined, outsider]) {
    await expectStatus(await http('GET', entries, actor), 403, 'entry list denied')
    await expectStatus(await http('GET', `${entries}/count`, actor), 403, 'entry count denied')
    await expectStatus(await http('GET', `${entries}/${first.id}`, actor), 403, 'entry id denied')
    await assert.rejects(() => payload.find({ collection: entries, user: actor?.user }))
    await assert.rejects(() => payload.count({ collection: entries, user: actor?.user }))
  }
  await expectStatus(await http('GET', `${entries}/${first.id}`, foreign), 404, 'foreign entry by id')
  assert.equal((await expectStatus(await http('GET', `${entries}?where[id][equals]=${first.id}`, foreign), 200, 'foreign where')).totalDocs, 0)
  assert.equal((await expectStatus(await http('GET', `${entries}/count?where[site][equals]=${a.id}`, foreign), 200, 'foreign count')).totalDocs, 0)
  for (const path of [`/public/v1/listing?siteId=ter42-a&model=${entries}`, `/public/v1/content?siteId=ter42-a&pathname=%2F${entries}%2F${first.id}%2F`]) {
    const response = await fetch(rest + path)
    assert.ok(response.status >= 400, 'no public projection: ' + response.status)
    assert.ok(!(await response.text()).includes('Salkantay'))
  }

  // ---------- Updates ----------
  const patch = (actor: Actor | undefined, body: unknown, id = first.id) => http('PATCH', `${entries}/${id}`, actor, body)
  const next = { title: 'Salkantay 2' }
  for (const actor of [undefined, reviewer, foreign, outsider]) {
    await expectStatus(await patch(actor, { revision: 1, values: next }), 403, 'unauthorized update')
    await assert.rejects(() => payload.update({ collection: entries, id: first.id, user: actor?.user, data: { revision: 1, values: next } }))
  }
  await expectStatus(await patch(editor, { revision: 1, values: next }, 999999), 403, 'missing entry')
  for (const revision of [undefined, null, 0, 2, '1']) await expectStatus(await patch(editor, { revision, values: next }), 409, 'bad revision ' + revision)
  await assert.rejects(() => payload.update({ collection: entries, id: first.id, user: editor.user, data: { values: next } }), /revision/)
  await expectStatus(await patch(editor, { revision: 1 }), 400, 'values are a required replacement')
  await expectStatus(await patch(editor, { revision: 1, values: { days: 2 } }), 400, 'partial values')
  await expectStatus(await patch(editor, { revision: 1, values: next, site: b.id }), 400, 'move site')
  await expectStatus(await patch(editor, { revision: 1, values: next, definition: foreignType.id }), 403, 'move to foreign type')
  await expectStatus(await patch(editor, { revision: 1, values: { name: 'x' }, definition: other.id }), 409, 'move to other type')
  await expectStatus(await http('PATCH', `${entries}?where[id][equals]=${first.id}`, editor, { revision: 1, values: next }), 403, 'bulk entry patch')
  await assert.rejects(() => payload.update({ collection: entries, where: { id: { equals: first.id } }, user: editor.user, data: { revision: 1, values: next } }), /Bulk/)
  for (const actor of [editor, admin, undefined]) await expectStatus(await http('DELETE', `${entries}/${first.id}`, actor), 403, 'delete entry')
  await expectStatus(await http('DELETE', `${entries}?where[id][equals]=${first.id}`, editor), [400, 403], 'bulk entry delete')
  await assert.rejects(() => payload.delete({ collection: entries, id: first.id, user: editor.user }), /cannot be removed/)
  await assert.rejects(() => payload.duplicate({ collection: entries, id: first.id, user: editor.user }))
  assert.deepEqual((await query<{ revision: string; values: object }>('SELECT revision, "values" FROM declarative_entries WHERE id=$1', [first.id]))[0], { revision: '1', values })

  // A successful update replaces the object: omitted optional values disappear.
  const second = (await expectStatus(await patch(editor, { revision: 1, values: next }), 200, 'update')).doc as Doc
  assert.equal(second.revision, 2)
  assert.deepEqual(second.values, next)
  assert.deepEqual((await query<{ values: object }>('SELECT "values" FROM declarative_entries WHERE id=$1', [first.id]))[0].values, next)
  await expectStatus(await patch(editor, { revision: 1, values }), 409, 'replayed update')
  // The panel resubmits every form property.
  const third = (await expectStatus(await patch(editor, { id: first.id, site: a.id, definition: v1.id, revision: 2, values, updatedAt: '2000-01-01T00:00:00.000Z', createdAt: '2000-01-01T00:00:00.000Z' }), 200, 'panel-shaped update')).doc as Doc & { createdAt: string }
  assert.equal(third.revision, 3)
  assert.ok(!third.createdAt.startsWith('2000'))
  const races = await Promise.all(['one', 'two', 'three', 'four'].map(title => patch(editor, { revision: 3, values: { title } })))
  assert.deepEqual(races.map(response => response.status).sort(), [200, 409, 409, 409])
  await Promise.all(races.map(response => response.text()))

  // ---------- Type versioning ----------
  const evolved = [...attributes, { key: 'guided', label: 'Guided', type: 'boolean', required: true }]
  const versionRace = await Promise.all([1, 2, 3].map(() => http('POST', definitions, admin, definition(2, { attributes: evolved }))))
  assert.deepEqual(versionRace.map(response => response.status).sort(), [201, 409, 409])
  await Promise.all(versionRace.map(response => response.text()))
  const v2 = (await query<{ id: number }>(`SELECT id FROM declarative_definitions WHERE site_id=$1 AND key='trail' AND version=2`, [a.id]))[0]
  await expectStatus(await http('POST', entries, editor, entry()), 409, 'new entry on superseded version')
  // Existing records keep their pinned version and its rules.
  await expectStatus(await patch(editor, { revision: 4, values: { title: 'Pinned', guided: true } }), 400, 'v1 rejects v2 field')
  await expectStatus(await patch(editor, { revision: 4, values: { title: 'Pinned' } }), 200, 'stay on v1')
  await expectStatus(await patch(editor, { revision: 5, definition: v2.id, values: { title: 'Moved' } }), 400, 'v2 required field')
  const moved = (await expectStatus(await patch(editor, { revision: 5, definition: v2.id, values: { title: 'Moved', guided: false } }), 200, 'move to v2')).doc as Doc
  assert.equal(moved.revision, 6)
  await expectStatus(await patch(editor, { revision: 6, definition: v1.id, values: next }), 409, 'no downgrade')

  // Versions order numerically, not as text, once a type passes version 9.
  const lodges: number[] = [other.id]
  const lodge = (version: number) => payload.create({ collection: definitions, user: admin.user, overrideAccess: false,
    data: definition(version, { key: 'lodge', label: 'Lodge', attributes: [{ key: 'name', label: 'Name', type: 'text', required: true }] }) as never })
  for (let version = 2; version <= 9; version++) lodges.push((await lodge(version)).id)
  const stay = (await expectStatus(await http('POST', entries, editor, { definition: lodges[8], values: { name: 'Nine' } }), 201, 'entry on v9')).doc as Doc
  lodges.push((await lodge(10)).id)
  await expectStatus(await patch(editor, { revision: 1, definition: lodges[9], values: { name: 'Ten' } }, stay.id), 200, 'v9 to v10')
  await expectStatus(await patch(editor, { revision: 2, definition: lodges[8], values: { name: 'Nine' } }, stay.id), 409, 'v10 to v9')

  // ---------- Audit ----------
  type Event = { collection: string; document_id: number; actor_id: number; operation: string; revision: number; definition_id: number; snapshot: Record<string, unknown> }
  const events = await query<Event>(`SELECT * FROM declarative_events WHERE collection=$1 AND document_id=$2 ORDER BY revision`, [entries, first.id])
  assert.deepEqual(events.map(event => [event.revision, event.operation, event.actor_id]), [1, 2, 3, 4, 5, 6].map(revision => [revision, revision === 1 ? 'create' : 'update', editor.user.id]))
  assert.deepEqual(events[0].snapshot, values)
  assert.deepEqual(events[1].snapshot, next)
  assert.deepEqual([events[0].definition_id, events[5].definition_id], [v1.id, v2.id])
  const sealed = (await query<Event>(`SELECT * FROM declarative_events WHERE collection=$1 AND document_id=$2`, [definitions, v1.id]))
  assert.equal(sealed.length, 1)
  assert.equal(sealed[0].actor_id, admin.user.id)
  assert.deepEqual((sealed[0].snapshot.attributes as { key: string }[]).map(item => item.key), ['title', 'days', 'since', 'level'])

  // ---------- PostgreSQL and adapter-level negatives ----------
  // A site without grants isolates the declarative retention constraint.
  const unused = await site('ter42-unused', 'draft')
  await payload.create({ collection: definitions, user: admin.user, overrideAccess: false, data: definition(1, { site: unused.id }) as never })
  const solid = await ledger()
  const actorError = /Current declarative actor required/
  const insertType = (key: string, version: number, siteID = a.id) => `INSERT INTO declarative_definitions (site_id,key,version,label) VALUES (${siteID},'${key}',${version},'SQL')`
  const insertEntry = (definitionID: number, siteID: number, revision = 1) => `INSERT INTO declarative_entries (site_id,definition_id,revision,"values") VALUES (${siteID},${definitionID},${revision},'{}')`
  const adminID = admin.user.id as number, editorID = editor.user.id as number, foreignID = foreign.user.id as number
  await sqlRejects(raw(undefined, insertType('sql', 1)), actorError, 'no actor')
  await sqlRejects(raw(999999, insertType('sql', 1)), actorError, 'unknown actor')
  await sqlRejects(raw(editorID, insertType('sql', 1)), /Current administrator required/, 'editor is not admin')
  await sqlRejects(raw(adminID, insertType('trail', 9)), /Next definition version required/, 'version gap')
  await sqlRejects(raw(adminID, insertType('sql', 1)), /requires 1 to 30 fields/, 'no fields at commit')
  const sqlField = (key: string, options: string | null = null) => `INSERT INTO declarative_definitions_attributes
    (_order,_parent_id,id,key,label,type,options) VALUES (1,
    currval(pg_get_serial_sequence('declarative_definitions','id')),
    'sql-field','${key}','SQL','${options === null ? 'boolean' : 'select'}',${options === null ? 'NULL' : `'${options}'`})`
  for (const key of ['id', 'site', 'prototype', 'constructor', 'toString']) {
    await sqlRejects(raw(adminID, insertType('sql', 1), sqlField(key)), /declarative_definitions_attributes_key_check|23514/, `reserved SQL field ${key}`)
  }
  for (const [label, options] of [
    ['duplicate', 'same\nsame'], ['too many', Array.from({ length: 51 }, (_, i) => `item${i}`).join('\n')],
    ['too long', 'x'.repeat(81)], ['surrounding space', ' item'],
  ] as const) {
    await sqlRejects(raw(adminID, insertType('sql', 1), sqlField('choice', options)),
      /Select options must be/, `invalid SQL options: ${label}`)
  }
  await sqlRejects(raw(adminID, `INSERT INTO declarative_definitions_attributes (_order,_parent_id,id,key,label,type) VALUES (9,${v1.id},'injected','injected','x','boolean')`), /sealed/, 'sealed version')
  for (const statement of [
    `UPDATE declarative_definitions SET label='x'`, `DELETE FROM declarative_definitions WHERE id=${v1.id}`,
    `UPDATE declarative_definitions_attributes SET required=false`, `DELETE FROM declarative_definitions_attributes`,
    `UPDATE declarative_events SET actor_id=0`, `DELETE FROM declarative_events`, `DELETE FROM declarative_entries`,
    `TRUNCATE declarative_events`, `TRUNCATE declarative_entries CASCADE`, `TRUNCATE declarative_definitions CASCADE`,
    `TRUNCATE declarative_definitions_attributes`,
  // Under the runtime role (TER-34) the privilege matrix refuses first; as owner the trigger does.
  ]) await sqlRejects(raw(adminID, statement), /Editorial evidence is immutable|42501|permission denied/, statement)
  await sqlRejects(raw(undefined, insertEntry(foreignType.id, b.id)), actorError, 'entry without actor')
  await sqlRejects(raw(undefined, `SELECT set_config('illapa.declarative_actor', '${adminID}', true)`, insertEntry(foreignType.id, b.id)),
    /42501.*actor attestation|Application actor attestation required/, 'SQL runtime cannot authenticate an administrator')
  await sqlRejects(raw(editorID, insertEntry(foreignType.id, b.id)), /Current site editor required/, 'cross site actor')
  await sqlRejects(raw(foreignID, insertEntry(v2.id, b.id)), /Latest same-site definition required/, 'cross site type')
  await sqlRejects(raw(editorID, insertEntry(v1.id, a.id)), /Latest same-site definition required/, 'superseded type')
  await sqlRejects(raw(editorID, insertEntry(v2.id, a.id, 2)), /Initial revision required/, 'initial revision')
  await sqlRejects(raw(editorID, `UPDATE declarative_entries SET revision=revision+2 WHERE id=${first.id}`), /next revision required/, 'revision gap')
  await sqlRejects(raw(editorID, `UPDATE declarative_entries SET "values"='{}' WHERE id=${first.id}`), /next revision required/, 'silent rewrite')
  await sqlRejects(raw(editorID, `UPDATE declarative_entries SET revision=revision+1, definition_id=${v1.id} WHERE id=${first.id}`), /Latest same-site|forward/, 'SQL downgrade')
  await sqlRejects(raw(editorID, `UPDATE declarative_entries SET revision=revision+1, definition_id=${lodges[9]} WHERE id=${first.id}`), /forward within their type/, 'SQL type change')
  await sqlRejects(raw(editorID, `UPDATE declarative_entries SET revision=revision+1, "values"='[]' WHERE id=${first.id}`), /23514/, 'non-object values')
  await sqlRejects(raw(adminID, `DELETE FROM sites WHERE id=${unused.id}`), /23503|foreign key/i, 'site with declarative data is retained')
  await sqlRejects(payload.db.create({ collection: entries, data: { site: a.id, definition: v2.id, revision: 1, values: {} } }), actorError, 'adapter create')
  await sqlRejects(payload.db.updateOne({ collection: entries, id: first.id, data: { revision: 7, values: {} } }), actorError, 'adapter update')
  await sqlRejects(payload.db.updateOne({ collection: definitions, id: v1.id, data: { label: 'adapter' } }), /immutable|23514|42501/, 'adapter definition update')
  await sqlRejects(payload.db.deleteOne({ collection: entries, where: { id: { equals: first.id } } }), /immutable|23514|42501/, 'adapter delete')
  // The attested setting is transaction local and cannot leak to a pooled connection.
  const req = await createLocalReq({}, payload)
  assert.equal(req.transactionID, undefined)
  const leaked = await payload.db.drizzle.execute<{ actor: string | null }>(sql`SELECT NULLIF(current_setting('illapa.declarative_actor', true), '') AS actor`)
  assert.equal(leaked.rows[0].actor, null)
  assert.deepEqual(await ledger(), solid, 'every rejected statement rolled back')

  // ---------- Live authority and site lifecycle ----------
  await payload.db.updateOne({ collection: 'users', id: editorID, data: { lockUntil: new Date(Date.now() + 3_600_000).toISOString() } }) // attested like Payload's lockout (TER-34)
  await expectStatus(await patch(editor, { revision: 6, values: next }), [401, 403], 'locked editor write')
  await expectStatus(await http('GET', entries, editor), [401, 403], 'locked editor read')
  await payload.db.updateOne({ collection: 'users', id: editorID, data: { lockUntil: null } })
  await payload.update({ collection: 'sites', id: a.id, user: admin.user, overrideAccess: false, data: { status: 'archived' } })
  await expectStatus(await patch(editor, { revision: 6, definition: v2.id, values: { title: 'Frozen', guided: true } }), 409, 'archived update')
  await expectStatus(await http('POST', entries, editor, { definition: v2.id, values: { title: 'Frozen', guided: true } }), 409, 'archived create')
  await expectStatus(await http('POST', definitions, admin, definition(3)), 409, 'archived definition')
  await sqlRejects(raw(editorID, `UPDATE declarative_entries SET revision=revision+1 WHERE id=${first.id}`), /Writable site required/, 'archived SQL')
  await expectStatus(await http('GET', `${entries}/${first.id}`, editor), 200, 'archived read remains')
  await payload.update({ collection: 'sites', id: a.id, user: admin.user, overrideAccess: false, data: { status: 'draft' } })
  await payload.delete({ collection: 'site-memberships', id: editorGrant.id, user: admin.user, overrideAccess: false })
  await expectStatus(await patch(editor, { revision: 6, values: next }), 403, 'revoked write with live token')
  await expectStatus(await http('GET', `${entries}/${first.id}`, editor), 403, 'revoked read with live token')
  await assert.rejects(() => payload.update({ collection: entries, id: first.id, user: editor.user, overrideAccess: true, data: { revision: 6, values: next } }))
  await sqlRejects(raw(editorID, `UPDATE declarative_entries SET revision=revision+1 WHERE id=${first.id}`), /Current site editor required/, 'revoked SQL')
  assert.deepEqual(await ledger(), solid)

  // Types and records were data only: no DDL ran after the migration.
  assert.deepEqual(await schemaFingerprint(), baseline)
  console.log('TER-42: REST, Local API and PostgreSQL declarative content checks passed', JSON.stringify(solid))
} finally {
  await payload.destroy()
}
