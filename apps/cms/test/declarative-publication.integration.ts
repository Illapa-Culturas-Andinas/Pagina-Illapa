/** TER-42 publication: workflow, governed exposure, lifecycle and public read
 * against a real server, Local API and PostgreSQL. Negatives and races included.
 *
 * Runs on the disposable `illapa_ter42_test` database, after or without
 * `declarative.integration.ts`, with the built CMS at CMS_TEST_REST_URL and
 * PUBLIC_READ_SITE_IDS=ter42-a,ter42-b. Every user, site and record is synthetic.
 */
import assert from 'node:assert/strict'
import { createLocalReq, getPayload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { declarativeFingerprint } from '../src/declarative/evidence'
import { declarativeCommand } from '../src/declarative/publication'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { signDeclarativeFixture } from './declarative-actor-fixture'

if (new URL(process.env.DATABASE_URL || '').pathname !== '/illapa_ter42_test') throw new Error('Dedicated disposable TER-42 database required')
const rest = process.env.CMS_TEST_REST_URL
assert.ok(rest, 'REST integration is mandatory; start the built CMS and set CMS_TEST_REST_URL')
assert.deepEqual((process.env.PUBLIC_READ_SITE_IDS ?? '').split(',').map(value => value.trim()).sort(), ['ter42-a', 'ter42-b'], 'public allowlist fixture')
const payload = await getPayload({ config })
const password = 'ter42-disposable-password-20-plus'
const stamp = Date.now().toString(36)
const entries = 'declarative-entries' as const
type Actor = { user: TypedUser; token: string; id: number }
type Doc = { id: number; revision: number; version: number }

const http = (method: string, path: string, actor?: Actor, body?: unknown, headers: Record<string, string> = {}) => fetch(`${rest}/api/${path}`, {
  method, headers: { 'content-type': 'application/json', ...(actor ? { authorization: 'JWT ' + actor.token } : {}), ...headers },
  ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
})
async function expectStatus(response: Response, status: number | number[], label: string) {
  const text = await response.text()
  assert.ok([status].flat().includes(response.status), `${label}: expected ${status}, got ${response.status} ${text.slice(0, 400)}`)
  return text ? JSON.parse(text) : undefined
}
const query = async <T extends object>(text: string, params: unknown[] = []) => (await payload.db.pool.query(text, params)).rows as T[]
// TER-34: the suite runs as the runtime role like the server. Fixture tampering
// (disabling an immutability trigger) is a schema-owner operation on its own pool.
const ownerURL = process.env.CMS_TEST_OWNER_DATABASE_URL
const { pg } = payload.db as unknown as { pg: { Pool: new (options: { connectionString: string; max: number }) => typeof payload.db.pool } }
const owner = ownerURL ? new pg.Pool({ connectionString: ownerURL, max: 1 }) : payload.db.pool
async function raw(actor: number | undefined, ...statements: string[]) {
  const client = await payload.db.pool.connect()
  try {
    await client.query('BEGIN')
    if (actor !== undefined) await signDeclarativeFixture(client, actor)
    for (const statement of statements) await client.query(statement)
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}
const sqlRejects = (promise: Promise<unknown>, pattern: RegExp, label: string) => assert.rejects(promise, (error: unknown) => {
  let current = error as { message?: string; code?: string; cause?: unknown } | undefined
  const seen: string[] = []
  while (current) { seen.push(`${current.code ?? ''} ${current.message ?? ''}`); current = current.cause as typeof current }
  assert.match(seen.join(' | '), pattern, label)
  return true
})
const publicGet = (path: string) => fetch(`${rest}/public/v1/${path}`)
async function publicJSON(path: string, status: number) {
  const response = await publicGet(path)
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0', path)
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow', path)
  const text = await response.text()
  assert.equal(response.status, status, `${path}: ${text.slice(0, 300)}`)
  return { body: JSON.parse(text), text }
}
const schemaFingerprint = async () => (await query(`SELECT
  (SELECT md5(string_agg(table_name||'.'||column_name||':'||udt_name, ',' ORDER BY table_name, column_name)) FROM information_schema.columns WHERE table_schema='public') AS columns,
  (SELECT md5(string_agg(indexdef, ',' ORDER BY indexname)) FROM pg_indexes WHERE schemaname='public') AS indexes,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') AS functions,
  (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal) AS triggers`))[0]

try {
  // ---------- Fixture ----------
  const login = async (email: string) => (await expectStatus(await http('POST', 'users/login', undefined, { email, password }), 200, 'login ' + email)).token as string
  const adminEmail = 'ter42-admin@example.test'
  const existing = await payload.find({ collection: 'users', overrideAccess: true, where: { email: { equals: adminEmail } }, limit: 1 })
  const seed = existing.docs[0] ?? await provisionAdministrator(payload, adminEmail, password)
  const actor = async (user: TypedUser | Record<string, unknown>): Promise<Actor> => {
    const typed = { ...user, collection: 'users' } as TypedUser
    return { user: typed, token: await login(String(user.email)), id: Number(user.id) }
  }
  const author = await actor(seed)
  const person = async (name: string, role: 'member' | 'administrator' = 'member') => actor(await payload.create({ collection: 'users', user: author.user,
    overrideAccess: false, data: { email: `ter42p-${name}-${stamp}@example.test`, password, role } }))
  const governor = await person('governor', 'administrator')
  const editor = await person('editor'), editor2 = await person('editor2'), reviewer = await person('reviewer'), reviewer2 = await person('reviewer2')
  const publisher = await person('publisher'), both = await person('both'), delegate = await person('delegate'), outsider = await person('outsider')
  const siteFor = async (siteId: string, status: 'draft' | 'active') => {
    const found = await payload.find({ collection: 'sites', user: author.user, overrideAccess: false, where: { siteId: { equals: siteId } }, limit: 1 })
    const doc = found.docs[0] ?? await payload.create({ collection: 'sites', user: author.user, overrideAccess: false,
      data: { siteId, name: siteId, primaryLocale: 'en', market: 'global', status } })
    if (doc.status !== status) await payload.update({ collection: 'sites', id: doc.id, user: author.user, overrideAccess: false, data: { status } })
    return doc.id as number
  }
  const b = await siteFor('ter42-b', 'active'), a = await siteFor('ter42-a', 'draft'), c = await siteFor(`ter42-c${stamp}`, 'active')
  const grant = (who: Actor, site: number, role: 'editor' | 'reviewer' | 'publisher') => payload.create({ collection: 'site-memberships',
    user: author.user, overrideAccess: false, data: { user: who.id, site, role } })
  for (const [who, role] of [[editor, 'editor'], [editor2, 'editor'], [reviewer, 'reviewer'], [reviewer2, 'reviewer'], [publisher, 'publisher'], [both, 'editor'], [both, 'reviewer']] as const) await grant(who, b, role)
  for (const [who, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) { await grant(who, a, role); await grant(who, c, role) }
  const reviewerGrant = await grant(reviewer2, a, 'reviewer')
  const key = `guide${stamp}`
  const attributes = [
    { key: 'title', label: 'Title', type: 'text', required: true, isPublic: true },
    { key: 'internal', label: 'Internal note', type: 'textarea' },
    { key: 'days', label: 'Days', type: 'integer', min: 1, max: 30, isPublic: true },
    { key: 'featured', label: 'Featured', type: 'boolean', isPublic: true },
  ]
  const define = async (site: number, typeKey: string, version: number, fields: object[] = attributes) => (await expectStatus(await http('POST',
    'declarative-definitions', author, { site, key: typeKey, version, label: 'Guide', attributes: fields }), 201, `define ${typeKey} v${version}`)).doc as Doc
  const baseline = await schemaFingerprint()

  // ---------- Definitions: explicit, private-by-default public markings ----------
  await expectStatus(await http('POST', 'declarative-definitions', author, { site: b, key, version: 1, label: 'Guide',
    attributes: [{ ...attributes[0], isPublic: 'yes' }] }), 400, 'non-boolean public marker')
  const v1 = await define(b, key, 1)
  const sealed = (await query<{ snapshot: { attributes: { key: string; is_public: boolean }[] } }>(`SELECT snapshot FROM declarative_events
    WHERE collection='declarative-definitions' AND document_id=$1`, [v1.id]))[0]
  assert.deepEqual(sealed.snapshot.attributes.map(item => [item.key, item.is_public]), [['title', true], ['internal', false], ['days', true], ['featured', true]])
  const plain = await define(b, `plain${stamp}`, 1, [{ key: 'title', label: 'Title', type: 'text' }])
  const onA = await define(a, key, 1), onC = await define(c, key, 1)

  // ---------- Governed exposure ----------
  const expose = (who: Actor | undefined, body: object, headers: Record<string, string> = {}) => http('POST', 'declarative-exposures', who, body, headers)
  const decision = (definition: number, value: 'enable' | 'disable', reason = 'Approved for the public guide') => ({ definition, decision: value, reason })
  for (const who of [undefined, editor, reviewer, publisher, outsider, delegate]) {
    await expectStatus(await expose(who, decision(v1.id, 'enable')), 403, 'non-governance exposure')
  }
  for (const overrideAccess of [false, true]) {
    await assert.rejects(() => payload.create({ collection: 'declarative-exposures', user: editor.user, overrideAccess, data: decision(v1.id, 'enable') as never }))
    await assert.rejects(() => payload.create({ collection: 'declarative-exposures', user: author.user, overrideAccess, data: decision(v1.id, 'enable') as never }), /Independent/)
  }
  await expectStatus(await expose(author, decision(v1.id, 'enable')), 403, 'the version author cannot expose it')
  await expectStatus(await expose(governor, decision(plain.id, 'enable')), 409, 'no public field')
  await expectStatus(await expose(governor, decision(v1.id, 'disable')), 409, 'disable without enable')
  await expectStatus(await expose(governor, decision(v1.id, 'enable'), { origin: 'https://untrusted.example' }), 403, 'cross origin exposure')
  for (const [label, body] of [
    ['client site', { ...decision(v1.id, 'enable'), site: b }], ['client actor', { ...decision(v1.id, 'enable'), actor: governor.id }],
    ['unknown property', { ...decision(v1.id, 'enable'), hooks: 'x' }], ['empty reason', decision(v1.id, 'enable', '  ')],
    ['control reason', decision(v1.id, 'enable', 'a\u0000b')], ['long reason', decision(v1.id, 'enable', 'x'.repeat(501))],
    ['bad decision', { ...decision(v1.id, 'enable'), decision: 'publish' }], ['bad definition', decision('x' as never, 'enable')],
  ] as const) await expectStatus(await expose(governor, body), 400, label)
  const missing = await expectStatus(await expose(governor, decision(999999, 'enable')), 403, 'missing definition')
  // SQL defence for writes that never reach the collection guard.
  const insertExposure = (definition: number, site: number, actorID: number, value = 'enable') =>
    `INSERT INTO declarative_exposures (definition_id, site_id, actor_id, decision, reason) VALUES (${definition}, ${site}, ${actorID}, '${value}', 'sql')`
  await sqlRejects(raw(undefined, insertExposure(v1.id, b, governor.id)), /declarative actor required/, 'SQL exposure without actor')
  await sqlRejects(raw(editor.id, insertExposure(v1.id, b, editor.id)), /governance authority/, 'SQL exposure by editor')
  await sqlRejects(raw(author.id, insertExposure(v1.id, b, author.id)), /Independent governance/, 'SQL exposure by author')
  await sqlRejects(raw(governor.id, insertExposure(v1.id, b, author.id)), /Attested actor/, 'SQL exposure impersonation')
  await sqlRejects(raw(governor.id, insertExposure(v1.id, a, governor.id)), /Same-site|23503|foreign key/i, 'SQL exposure site mismatch')
  await sqlRejects(raw(governor.id, insertExposure(plain.id, b, governor.id)), /public field/, 'SQL exposure without public field')
  assert.equal((await query('SELECT 1 FROM declarative_exposures WHERE definition_id = ANY($1)', [[v1.id, plain.id]])).length, 0, 'rejected decisions leave nothing')

  // ---------- Records start private ----------
  const create = async (who: Actor, definition: number, values: object) => (await expectStatus(await http('POST', entries, who,
    { definition, values }), 201, 'create entry')).doc as Doc
  const values = { title: 'Salkantay', internal: 'secret supplier margin', days: 5 }
  const e1 = await create(editor, v1.id, values)
  const [resource] = await query<{ state: string; version_id: string; author_id: number }>(`SELECT state, version_id, author_id FROM editorial_resources
    WHERE collection=$1 AND document_id=$2`, [entries, String(e1.id)])
  assert.deepEqual(resource, { state: 'draft', version_id: '1', author_id: editor.id })
  const [evidence] = await query<{ content_hash: string }>(`SELECT content_hash FROM editorial_revisions WHERE collection=$1 AND document_id=$2 AND version_id='1'`, [entries, String(e1.id)])
  assert.equal(evidence.content_hash, declarativeFingerprint({ site: b, entry: e1.id, revision: 1, definition: v1.id, values }))
  const records = `records?siteId=ter42-b&type=${key}`
  const notFound = await publicJSON(records, 404)
  assert.deepEqual(notFound.body, { error: { code: 'NOT_FOUND', message: 'Content unavailable' } })
  assert.deepEqual((await publicJSON(`records?siteId=ter42-b&type=nothing${stamp}`, 404)).body, notFound.body, 'unexposed and unknown types are identical')
  const enabled = (await expectStatus(await expose(governor, decision(v1.id, 'enable')), 201, 'governor exposes v1')).doc as { site: number; actor: number; decision: string }
  assert.equal(typeof enabled.site === 'object' ? (enabled.site as { id: number }).id : enabled.site, b)
  await expectStatus(await expose(governor, decision(v1.id, 'enable')), 409, 'repeated decision')
  assert.deepEqual((await publicJSON(records, 200)).body, { schemaVersion: 1, siteId: 'ter42-b', type: key, page: 1, nextPage: null, truncated: false, items: [] }, 'exposed but unpublished')
  await publicJSON(`record?siteId=ter42-b&type=${key}&id=${e1.id}`, 404)

  // ---------- Workflow authority ----------
  const command = (who: Actor | undefined, action: string, entry: Doc | number, revision?: number, headers: Record<string, string> = {}) =>
    http('POST', `${entries}/workflow`, who, { action, id: typeof entry === 'number' ? entry : entry.id, expectedRevision: revision ?? (typeof entry === 'number' ? 1 : entry.revision) }, headers)
  const step = async (who: Actor, action: string, entry: Doc, revision = entry.revision, status = 200) =>
    expectStatus(await command(who, action, entry, revision), status, `${action} by ${who.user.email}`)
  const foreignEntry = await create(editor, onA.id, { title: 'Other site' })
  for (const action of ['submit', 'approve', 'reject', 'return', 'publish', 'withdraw', 'archive']) {
    for (const who of [undefined, outsider, delegate]) await expectStatus(await command(who, action, e1), 403, `${action} without membership`)
  }
  const unknown = await expectStatus(await command(reviewer2, 'submit', 999999), 403, 'missing record')
  const foreign = await expectStatus(await command(reviewer2, 'submit', foreignEntry), 403, 'record of a site without that role')
  assert.deepEqual(foreign, unknown, 'missing and foreign records are indistinguishable')
  for (const [label, body] of [['unknown action', { action: 'restore', id: e1.id, expectedRevision: 1 }], ['extra field', { action: 'submit', id: e1.id, expectedRevision: 1, state: 'published' }],
    ['no revision', { action: 'submit', id: e1.id }], ['string revision', { action: 'submit', id: e1.id, expectedRevision: '1' }], ['bad id', { action: 'submit', id: 'x', expectedRevision: 1 }], ['array', [1]]] as const) {
    await expectStatus(await http('POST', `${entries}/workflow`, editor, body), 400, label)
  }
  await expectStatus(await command(editor, 'submit', e1, 1, { origin: 'https://untrusted.example' }), 403, 'cross origin command')
  await expectStatus(await command(reviewer, 'submit', e1), 403, 'reviewer cannot submit')
  await expectStatus(await command(editor, 'approve', e1), 403, 'editor cannot approve')
  await expectStatus(await command(publisher, 'approve', e1), 403, 'publisher cannot approve')
  await step(editor, 'submit', e1, 2, 409)
  await step(publisher, 'publish', e1, 1, 409)
  await step(editor, 'submit', e1)
  await step(editor, 'submit', e1, 1, 409)
  await step(publisher, 'publish', e1, 1, 409)
  // Separation: whoever wrote any revision never reviews, even with both roles.
  const mixed = await create(both, v1.id, { title: 'Both roles' })
  await step(both, 'submit', mixed)
  await step(both, 'approve', mixed, 1, 403)
  await expectStatus(await http('PATCH', `${entries}/${mixed.id}`, editor2, { revision: 1, values: { title: 'Edited by another' } }), 200, 'another editor revises')
  await step(editor2, 'submit', mixed, 2)
  await step(both, 'approve', mixed, 2, 403)
  // Two independent reviewers race for the single required vote.
  const race = await Promise.all([command(reviewer, 'approve', e1), command(reviewer2, 'approve', e1)])
  assert.deepEqual(race.map(response => response.status).sort(), [200, 409])
  await Promise.all(race.map(response => response.text()))
  // An edit retires the approval exactly as a TER-9 edit.
  const edited = (await expectStatus(await http('PATCH', `${entries}/${e1.id}`, editor, { revision: 1, values: { ...values, days: 6 } }), 200, 'edit while approved')).doc as Doc
  assert.equal(edited.revision, 2)
  await step(publisher, 'publish', e1, 2, 409)
  await step(publisher, 'publish', e1, 1, 409)
  await step(editor, 'submit', e1, 2)
  await step(reviewer, 'approve', e1, 2)
  await step(reviewer, 'approve', e1, 2, 409)
  await step(reviewer, 'publish', e1, 2, 403)
  // Two publications of the same approval: exactly one wins.
  const publications = await Promise.all([command(publisher, 'publish', e1, 2), command(publisher, 'publish', e1, 2)])
  assert.deepEqual(publications.map(response => response.status).sort(), [200, 409])
  await Promise.all(publications.map(response => response.text()))
  assert.equal((await query(`SELECT 1 FROM editorial_events WHERE collection=$1 AND document_id=$2 AND action='publish'`, [entries, String(e1.id)])).length, 1)
  assert.equal(Number((await query<{ revision: string }>('SELECT revision FROM declarative_entries WHERE id=$1', [e1.id]))[0].revision), 2, 'workflow never writes values')

  // ---------- Public projection ----------
  const expected = { id: String(e1.id), typeVersion: 1, fields: [{ key: 'title', label: 'Title', type: 'text', value: 'Salkantay' }, { key: 'days', label: 'Days', type: 'integer', value: 6 }] }
  const listing = await publicJSON(records, 200)
  assert.deepEqual(listing.body, { schemaVersion: 1, siteId: 'ter42-b', type: key, page: 1, nextPage: null, truncated: false, items: [expected] })
  const single = await publicJSON(`record?siteId=ter42-b&type=${key}&id=${e1.id}`, 200)
  assert.deepEqual(single.body, { schemaVersion: 1, siteId: 'ter42-b', type: key, ...expected })
  for (const text of [listing.text, single.text]) assert.ok(!text.includes('secret supplier margin') && !text.includes('internal'), 'private attribute leaked')
  await publicJSON(`record?siteId=ter42-b&type=${key}&id=${mixed.id}`, 404)
  await publicJSON(`record?siteId=ter42-b&type=${key}&id=${foreignEntry.id}`, 404)
  await publicJSON(`record?siteId=ter42-a&type=${key}&id=${e1.id}`, 404)
  await publicJSON(`records?siteId=ter42-b&type=${key}&extra=1`, 400)
  await publicJSON(`records?siteId=ter42-c${stamp}&type=${key}`, 404)
  // A later draft never replaces the published revision.
  const draft = (await expectStatus(await http('PATCH', `${entries}/${e1.id}`, editor, { revision: 2, values: { title: 'Unreviewed draft', days: 9 } }), 200, 'draft after publish')).doc as Doc
  assert.deepEqual((await publicJSON(records, 200)).body.items, [expected])
  // Every public read re-verifies the fingerprint of the published snapshot.
  const tamper = async (statement: string, label: string) => {
    await owner.query('ALTER TABLE declarative_events DISABLE TRIGGER immutable_declarative_events')
    try {
      await owner.query(statement, [e1.id])
      await publicJSON(records, 503)
      await publicJSON(`record?siteId=ter42-b&type=${key}&id=${e1.id}`, 503)
    } finally {
      await owner.query(`UPDATE declarative_events SET snapshot = $2 WHERE collection='declarative-entries' AND document_id=$1 AND revision=2`, [e1.id, JSON.stringify({ ...values, days: 6 })])
      await owner.query('ALTER TABLE declarative_events ENABLE TRIGGER immutable_declarative_events')
    }
    assert.deepEqual((await publicJSON(records, 200)).body.items, [expected], label)
  }
  await tamper(`UPDATE declarative_events SET snapshot = jsonb_set(snapshot, '{title}', '"Tampered"') WHERE collection='declarative-entries' AND document_id=$1 AND revision=2`, 'tampered value')
  await tamper(`UPDATE declarative_events SET snapshot = snapshot || '{"title": 7}' WHERE collection='declarative-entries' AND document_id=$1 AND revision=2`, 'type violation')
  for (const statement of [`UPDATE declarative_events SET snapshot='{}' WHERE document_id=${e1.id}`, `UPDATE editorial_revisions SET content_hash=repeat('0',64) WHERE document_id='${e1.id}'`,
    `DELETE FROM editorial_events WHERE document_id='${e1.id}'`, `UPDATE declarative_exposures SET decision='disable'`, `DELETE FROM declarative_exposures`, `TRUNCATE declarative_exposures CASCADE`]) {
    await sqlRejects(raw(undefined, statement), /immutable|42501/, statement) // runtime: privilege; owner: trigger
  }

  // ---------- Exposure lifecycle, delegation and versions ----------
  for (const who of [author, governor]) {
    await expectStatus(await http('PATCH', `declarative-exposures/${(await query<{ id: number }>('SELECT id FROM declarative_exposures WHERE definition_id=$1', [v1.id]))[0].id}`, who, { decision: 'disable' }), 403, 'exposure patch')
    await expectStatus(await http('DELETE', `declarative-exposures?where[definition][equals]=${v1.id}`, who), [400, 403], 'exposure delete')
  }
  const visibleTo = async (who: Actor | undefined) => who ? (await expectStatus(await http('GET', `declarative-exposures?limit=100&where[definition][equals]=${v1.id}`, who), [200, 403], 'list exposures')) : undefined
  assert.equal((await visibleTo(reviewer)).totalDocs, 1, 'members read their site decisions')
  await expectStatus(await http('GET', 'declarative-exposures'), 403, 'anonymous exposures')
  await expectStatus(await http('GET', 'declarative-exposures', outsider), 403, 'outsider exposures')
  await expectStatus(await expose(governor, decision(v1.id, 'disable', 'Paused by governance')), 201, 'disable v1')
  assert.deepEqual((await publicJSON(records, 404)).body, notFound.body, 'withdrawn exposure closes the type at once')
  await publicJSON(`record?siteId=ter42-b&type=${key}&id=${e1.id}`, 404)
  // A TER-44 policy delegate governs exposure of the delegated site only.
  await payload.create({ collection: 'policy-delegations', user: author.user, data: { user: delegate.id, decision: 'grant', siteKey: 'ter42-b' } })
  const delegated = await expectStatus(await expose(delegate, decision(onA.id, 'enable')), 403, 'delegate outside its site')
  assert.deepEqual(delegated, missing, 'foreign and missing definitions are indistinguishable')
  await expectStatus(await expose(delegate, decision(v1.id, 'enable', 'Delegated re-enable')), 201, 'delegate re-enables v1')
  assert.deepEqual((await publicJSON(records, 200)).body.items, [expected])
  const v2 = await define(b, key, 2, [...attributes, { key: 'region', label: 'Region', type: 'select', options: 'Cusco\nPuno', isPublic: true }])
  const e3 = await create(editor2, v2.id, { title: 'Titicaca', region: 'Puno', internal: 'not for guests' })
  await step(editor2, 'submit', e3); await step(reviewer, 'approve', e3); await step(publisher, 'publish', e3)
  assert.deepEqual((await publicJSON(records, 200)).body.items.map((item: { id: string }) => item.id), [String(e1.id)], 'a published record of an unexposed version stays private')
  await expectStatus(await expose(delegate, decision(v2.id, 'enable', 'Second version reviewed')), 201, 'delegate exposes v2')
  const mixedVersions = (await publicJSON(records, 200)).body
  assert.deepEqual(mixedVersions.items.map((item: { id: string; typeVersion: number }) => [item.id, item.typeVersion]), [[String(e1.id), 1], [String(e3.id), 2]])
  assert.deepEqual(mixedVersions.items[1].fields.map((field: { key: string }) => field.key), ['title', 'region'])
  // Pagination over published records, bound to the request.
  const page = await publicJSON(`${records}&limit=1`, 200)
  assert.equal(page.body.nextPage, 2)
  assert.deepEqual((await publicJSON(`${records}&limit=1&page=2`, 200)).body.items.map((item: { id: string }) => item.id), [String(e3.id)])
  assert.deepEqual((await publicJSON(`${records}&limit=1&page=3`, 200)).body.items, [])
  await payload.create({ collection: 'policy-delegations', user: author.user, data: { user: delegate.id, decision: 'revoke', siteKey: 'ter42-b' } })
  await expectStatus(await expose(delegate, decision(v2.id, 'disable', 'After revocation')), 403, 'revoked delegate')

  // ---------- Withdrawal and archival ----------
  await step(editor, 'withdraw', draft, draft.revision, 403)
  await step(publisher, 'withdraw', draft)
  await step(publisher, 'withdraw', draft, draft.revision, 409)
  await publicJSON(`record?siteId=ter42-b&type=${key}&id=${e1.id}`, 404)
  assert.deepEqual((await publicJSON(records, 200)).body.items.map((item: { id: string }) => item.id), [String(e3.id)])
  // Publishing again requires a fresh review of the current revision.
  await step(publisher, 'publish', draft, draft.revision, 409)
  await step(editor, 'submit', draft); await step(reviewer2, 'approve', draft); await step(publisher, 'publish', draft)
  assert.deepEqual((await publicJSON(`record?siteId=ter42-b&type=${key}&id=${e1.id}`, 200)).body.fields, [
    { key: 'title', label: 'Title', type: 'text', value: 'Unreviewed draft' }, { key: 'days', label: 'Days', type: 'integer', value: 9 }])
  const status = await expectStatus(await http('GET', `${entries}/workflow?id=${e1.id}`, publisher), 200, 'status')
  assert.equal(status.visible, true)
  assert.deepEqual(status.actions, ['withdraw', 'archive'])
  assert.ok(!JSON.stringify(status).includes('Unreviewed draft'), 'status carries no values')
  for (const who of [undefined, outsider]) await expectStatus(await http('GET', `${entries}/workflow?id=${e1.id}`, who), 403, 'status denied')
  for (const who of [author, governor]) await expectStatus(await http('GET', `${entries}/workflow?id=${e1.id}`, who), 200, 'administrator workflow status')
  await step(publisher, 'archive', draft)
  await publicJSON(`record?siteId=ter42-b&type=${key}&id=${e1.id}`, 404)
  await expectStatus(await http('PATCH', `${entries}/${e1.id}`, editor, { revision: draft.revision, values }), 409, 'archived record edit')
  for (const [who, action] of [[editor, 'submit'], [publisher, 'publish'], [publisher, 'withdraw'], [publisher, 'archive']] as const) await step(who, action, draft, draft.revision, 409)
  await sqlRejects(raw(editor.id, `UPDATE declarative_entries SET revision=revision+1 WHERE id=${e1.id}`), /Archived records are frozen/, 'archived SQL update')
  assert.deepEqual((await expectStatus(await http('GET', `${entries}/workflow?id=${e1.id}`, publisher), 200, 'archived status')).actions, [])
  await expectStatus(await http('GET', `${entries}/${e1.id}`, reviewer), 200, 'archived record remains readable to members')

  // ---------- TER-44 policies apply to declarative records ----------
  const policy = (revision: number, extra: object) => payload.create({ collection: 'editorial-policies', user: author.user,
    data: { siteKey: 'ter42-b', model: 'declarative-entries', revision, reviewers: 1, ...extra } as never })
  await policy(1, { reviewers: 2 })
  const quorum = await create(editor, v2.id, { title: 'Quorum' })
  await step(editor, 'submit', quorum)
  assert.equal((await step(reviewer, 'approve', quorum)).state, 'in-review', 'a partial vote keeps the record in review')
  await step(reviewer, 'approve', quorum, 1, 409)
  await step(publisher, 'publish', quorum, 1, 409)
  assert.equal((await step(reviewer2, 'approve', quorum)).state, 'approved')
  await step(publisher, 'publish', quorum)
  await policy(2, { reviewOnly: true })
  const reviewOnly = await create(editor, v2.id, { title: 'Review only' })
  await step(editor, 'submit', reviewOnly); await step(reviewer, 'approve', reviewOnly)
  await step(publisher, 'publish', reviewOnly, 1, 409)
  await policy(3, {})

  // ---------- Live authority, Local API and site lifecycle ----------
  const revoked = await create(editor, onA.id, { title: 'Revoked reviewer' })
  await step(editor, 'submit', revoked); await step(reviewer2, 'approve', revoked)
  await payload.update({ collection: 'sites', id: a, user: author.user, overrideAccess: false, data: { status: 'active' } })
  await payload.delete({ collection: 'site-memberships', id: reviewerGrant.id, user: author.user, overrideAccess: false })
  await step(publisher, 'publish', revoked, 1, 409)
  await step(editor, 'return', revoked)
  await payload.update({ collection: 'sites', id: a, user: author.user, overrideAccess: false, data: { status: 'draft' } })
  await step(editor, 'submit', revoked); await step(reviewer, 'approve', revoked)
  await step(publisher, 'publish', revoked, 1, 409)
  await payload.update({ collection: 'sites', id: a, user: author.user, overrideAccess: false, data: { status: 'active' } })
  await expectStatus(await expose(governor, decision(onA.id, 'enable', 'Site A guide')), 201, 'expose on A')
  await payload.db.updateOne({ collection: 'users', id: publisher.id, data: { lockUntil: new Date(Date.now() + 3_600_000).toISOString() } }) // attested like Payload's lockout (TER-34)
  await step(publisher, 'publish', revoked, 1, [401, 403] as never)
  await payload.db.updateOne({ collection: 'users', id: publisher.id, data: { lockUntil: null } })
  const local = async (who: Actor | undefined, input: object) => declarativeCommand(await createLocalReq({ user: who?.user }, payload), input)
  await assert.rejects(() => local(undefined, { action: 'publish', id: revoked.id, expectedRevision: 1 }), /Authentication required/)
  await assert.rejects(() => local(outsider, { action: 'publish', id: revoked.id, expectedRevision: 1 }), /Recurso editorial no disponible\./)
  const nested = await createLocalReq({ user: publisher.user }, payload)
  nested.transactionID = 'caller-owned'
  await assert.rejects(() => declarativeCommand(nested, { action: 'publish', id: revoked.id, expectedRevision: 1 }), /owns its transaction/)
  assert.equal((await local(publisher, { action: 'publish', id: revoked.id, expectedRevision: 1 })).state, 'published')
  assert.equal((await publicJSON(`records?siteId=ter42-a&type=${key}`, 200)).body.items.length, 1)
  await payload.create({ collection: 'policy-delegations', user: author.user, data: { user: delegate.id, decision: 'grant', siteKey: 'ter42-a' } })
  await payload.update({ collection: 'sites', id: a, user: author.user, overrideAccess: false, data: { status: 'archived' } })
  await publicJSON(`records?siteId=ter42-a&type=${key}`, 404)
  await step(publisher, 'withdraw', revoked, 1, 409)
  await expectStatus(await expose(delegate, decision(onA.id, 'enable', 'x')), 409, 'enable on archived site')
  await expectStatus(await expose(governor, decision(onA.id, 'disable', 'Closing the archived site')), 403, 'no implicit authority on archived sites')
  await expectStatus(await expose(delegate, decision(onA.id, 'disable', 'Closing the archived site')), 201, 'explicit authority can close archived exposure')
  await payload.update({ collection: 'sites', id: a, user: author.user, overrideAccess: false, data: { status: 'draft' } })
  // A site outside the public allowlist never reads, whatever its state.
  await expectStatus(await expose(governor, decision(onC.id, 'enable', 'Not allowlisted')), 201, 'expose on C')
  const hidden = await create(editor, onC.id, { title: 'Not allowlisted' })
  await step(editor, 'submit', hidden); await step(reviewer, 'approve', hidden); await step(publisher, 'publish', hidden)
  await publicJSON(`records?siteId=ter42-c${stamp}&type=${key}`, 404)

  // ---------- Evidence and audit ----------
  const history = await query<{ action: string; actor_id: number; version_id: string }>(`SELECT action, actor_id, version_id FROM editorial_events
    WHERE collection=$1 AND document_id=$2 ORDER BY id`, [entries, String(e1.id)])
  assert.deepEqual(history.map(event => event.action), ['create', 'submit', 'approve', 'edit', 'submit', 'approve', 'publish', 'edit', 'withdraw', 'submit', 'approve', 'publish', 'archive'])
  assert.equal(history.find(event => event.action === 'withdraw')?.version_id, '2', 'withdrawal names the revision it retired')
  const decisions = await query<{ decision: string; actor_id: number; reason: string }>(`SELECT decision, actor_id, reason FROM declarative_exposures WHERE definition_id=$1 ORDER BY id`, [v1.id])
  assert.deepEqual(decisions.map(row => [row.decision, row.actor_id]), [['enable', governor.id], ['disable', governor.id], ['enable', delegate.id]])
  assert.deepEqual(await schemaFingerprint(), baseline, 'publication and exposure are data only: no DDL at runtime')
  console.log('TER-42: declarative workflow, governed exposure, lifecycle and public read checks passed')
} finally {
  if (owner !== payload.db.pool) await owner.end()
  await payload.destroy()
}
