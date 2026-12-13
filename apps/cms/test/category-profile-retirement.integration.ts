/** Retirada compatible de «Perfil sugerido para páginas nuevas» (corrección
 * funcional 07-12-2026, TER-38/TER-37) sobre datos poblados anteriores.
 *
 *   RETIREMENT_PHASE=seed    PAYLOAD_CONFIG_PATH=test/pre-retirement.config.ts
 *     El comportamiento de la versión anterior escribe, atesta, aprueba y publica
 *     categorías con `defaultProfile` mediante el comando editorial real.
 *   RETIREMENT_PHASE=verify  (configuración de producción)
 *     Con el campo retirado, las huellas aprobadas siguen verificando: lectura
 *     pública de la categoría y de una página que cuelga de ella, aprobación de
 *     una versión en revisión y publicación de una versión aprobada anteriores.
 *     Las columnas y los valores históricos permanecen; una versión nueva no
 *     persiste el campo y el comando rechaza cualquier entrada para él.
 *
 * El CMS corre como illapa_app; una conexión propietaria solo lee el esquema.
 * Bases desechables y contenido sintético. RETIREMENT_STATE conserva los
 * identificadores y las salidas públicas entre las dos fases. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { APIError, createLocalReq, getPayload, type TypedUser } from 'payload'
import { editorialCommand } from '../src/editorial/workflow'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { verifiesFingerprint } from '../src/editorial/fingerprint'
import { readTerm } from '../src/public/term'
import { readPublicPageV2 } from '../src/public/v2'

const phase = process.env.RETIREMENT_PHASE
assert.ok(phase === 'seed' || phase === 'verify', 'RETIREMENT_PHASE=seed|verify')
const stateFile = process.env.RETIREMENT_STATE ?? ''
assert.ok(stateFile, 'RETIREMENT_STATE is required')
const database = new URL(process.env.DATABASE_URL ?? '')
assert.equal(database.username, 'illapa_app')
assert.match(database.pathname, /^\/illapa_disposable_[a-f0-9]{32}$/, 'disposable database required')
const ownerURL = new URL(process.env.CMS_TEST_OWNER_DATABASE_URL ?? '')
assert.equal(ownerURL.username, 'illapa_owner')
assert.equal(ownerURL.pathname, database.pathname)

type Doc = { id: string; version: string; state?: string }
type State = { realm: string; siteId: string; published: Doc; approved: Doc; review: Doc; page: Doc
  hashes: Record<string, string>; term: unknown; pageV2: unknown }

// The seed phase selects the previous behaviour explicitly; verify runs production.
const config = phase === 'seed' ? (await import('./pre-retirement.config')).default : (await import('../src/payload.config')).default
const payload = await getPayload({ config })
const { pg } = payload.db as unknown as { pg: { Pool: new (options: { connectionString: string; max: number }) => typeof payload.db.pool } }
const owner = new pg.Pool({ connectionString: ownerURL.toString(), max: 1 })
const status = async (promise: Promise<unknown>) => { try { await promise; return 200 } catch (error) { return error instanceof APIError ? error.status : 500 } }
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
const fieldsOf = (slug: 'pages' | 'categories'): readonly string[] => payload.collections[slug].config.custom?.illapaEditorial.contentFields

try {
  assert.equal((await payload.db.pool.query('SELECT current_user AS u')).rows[0].u, 'illapa_app')
  const person = async (realm: string, name: string) => {
    const doc = (await payload.find({ collection: 'users', where: { email: { equals: `${realm}-${name}@example.test` } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
    assert.ok(doc, `account ${name} of the seed phase`)
    return { ...doc, collection: 'users' as const }
  }
  const call = async (user: TypedUser, slug: 'pages' | 'categories', input: object) =>
    editorialCommand(await createLocalReq({ user }, payload), slug, fieldsOf(slug), input) as Promise<Doc>
  const step = (name: string, doc: Doc, content?: object) => ({ action: name, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
  const evidence = async (slug: string, doc: Doc) => (await payload.db.pool.query(`SELECT content_hash, fingerprint_algorithm FROM editorial_revisions
    WHERE collection = $1 AND document_id = $2 AND version_id = $3`, [slug, doc.id, doc.version])).rows[0] as { content_hash: string; fingerprint_algorithm: string }
  const stored = async (version: string) => (await owner.query('SELECT version_default_profile::text AS profile FROM _categories_v WHERE id = $1', [Number(version)])).rows[0]?.profile ?? null

  if (phase === 'seed') {
    // The pre-retirement fixture really marks nothing as retired.
    const field = payload.collections.categories.config.fields.find(entry => 'name' in entry && entry.name === 'defaultProfile')
    assert.ok(field && 'custom' in field && field.custom?.illapaRetired !== true, 'seed phase runs the previous release behaviour')
    const realm = 'ret-' + randomUUID().slice(0, 8)
    const password = 'disposable-retirement-password-' + realm
    const existing = (await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
    const admin = { ...(existing ?? await provisionAdministrator(payload, `${realm}-admin@example.test`, password)), collection: 'users' as const }
    const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false,
      data: { siteId: `${realm}-es`, name: 'Retirada ES', primaryLocale: 'es', market: 'global', status: 'active' } })
    for (const [name, role] of [['editor', 'editor'], ['reviewer', 'reviewer'], ['publisher', 'publisher']] as const) {
      const user = await payload.create({ collection: 'users', user: admin, overrideAccess: false, data: { email: `${realm}-${name}@example.test`, password, role: 'member' } })
      await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: site.id, role } })
    }
    const [editor, reviewer, publisher] = [await person(realm, 'editor'), await person(realm, 'reviewer'), await person(realm, 'publisher')]
    const create = (slug: 'pages' | 'categories', content: object) => call(editor, slug, { action: 'create', siteId: site.siteId, content })
    const published = await create('categories', { title: 'Destinos', slug: 'destinos', defaultProfile: 'destination', seoTitle: 'Destinos', seoDescription: 'Sintético' })
    await call(editor, 'categories', step('submit', published)); await call(reviewer, 'categories', step('approve', published))
    assert.equal((await call(publisher, 'categories', step('publish', published))).state, 'published')
    const approved = await create('categories', { title: 'Sur', slug: 'sur', parent: Number(published.id), defaultProfile: 'tour' })
    await call(editor, 'categories', step('submit', approved))
    assert.equal((await call(reviewer, 'categories', step('approve', approved))).state, 'approved')
    const review = await create('categories', { title: 'Blog', slug: 'blog', defaultProfile: 'article' })
    assert.equal((await call(editor, 'categories', step('submit', review))).state, 'in-review')
    const page = await create('pages', { title: 'Puno', slug: 'puno', pageKind: 'generic', primaryCategory: Number(published.id), summary: 'Resumen Puno', body: rich('Cuerpo Puno'),
      seo: { title: 'Puno', description: 'Descripción sintética', indexIntent: 'noindex' } })
    await call(editor, 'pages', step('submit', page)); await call(reviewer, 'pages', step('approve', page))
    assert.equal((await call(publisher, 'pages', step('publish', page))).state, 'published')
    // The populated data really carries the field in the attested versions.
    for (const [doc, profile] of [[published, 'destination'], [approved, 'tour'], [review, 'article']] as const) assert.equal(await stored(doc.version), profile)
    const hashes = Object.fromEntries(await Promise.all([published, approved, review].map(async doc => [doc.id, (await evidence('categories', doc)).content_hash])))
    const state: State = { realm, siteId: site.siteId, published, approved, review, page, hashes,
      term: await readTerm(payload, { siteId: site.siteId, model: 'categories', slug: 'destinos' }),
      pageV2: await readPublicPageV2(payload, site.siteId, '/destinos/puno/') }
    writeFileSync(stateFile, JSON.stringify(state))
    console.log('Pre-retirement categories with a suggested profile written, attested, approved and published through the real workflow')
  } else {
    const state = JSON.parse(readFileSync(stateFile, 'utf8')) as State
    const field = payload.collections.categories.config.fields.find(entry => 'name' in entry && entry.name === 'defaultProfile')
    assert.ok(field && 'custom' in field && field.custom?.illapaRetired === true, 'verify phase runs the retired field')
    const [editor, reviewer, publisher] = [await person(state.realm, 'editor'), await person(state.realm, 'reviewer'), await person(state.realm, 'publisher')]
    // 1. Columns and historical values are intact; evidence is unchanged.
    const columns = (await owner.query(`SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name IN ('default_profile', 'version_default_profile') ORDER BY table_name`)).rows
    assert.deepEqual(columns, [{ table_name: '_categories_v', column_name: 'version_default_profile' }, { table_name: 'categories', column_name: 'default_profile' }])
    for (const [doc, profile] of [[state.published, 'destination'], [state.approved, 'tour'], [state.review, 'article']] as const) {
      assert.equal(await stored(doc.version), profile, 'historical value preserved')
      assert.equal((await evidence('categories', doc)).content_hash, state.hashes[doc.id], 'historical evidence untouched')
      const native = (await payload.findVersions({ collection: 'categories', where: { id: { equals: Number(doc.version) } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
      assert.ok(verifiesFingerprint(native.version, fieldsOf('categories'), Number(Reflect.get(native.version, 'site')), await evidence('categories', doc), 'taxonomy'),
        `approved digest of version ${doc.version} still verifies`)
    }
    // 2. Public reads of the published category and of a page below it are unchanged.
    assert.deepEqual(await readTerm(payload, { siteId: state.siteId, model: 'categories', slug: 'destinos' }), state.term)
    assert.deepEqual(await readPublicPageV2(payload, state.siteId, '/destinos/puno/'), state.pageV2)
    // 3. Workflow continues on historical versions: approval and publication verify their evidence.
    assert.equal((await call(reviewer, 'categories', step('approve', state.review))).state, 'approved')
    assert.equal((await call(publisher, 'categories', step('publish', state.review))).state, 'published')
    assert.equal((await call(publisher, 'categories', step('publish', state.approved))).state, 'published')
    assert.equal((await readTerm(payload, { siteId: state.siteId, model: 'categories', slug: 'sur' }) as { slug: string }).slug, 'sur')
    // 4. The field is no longer writable, and a new version never inherits it.
    const beforeDraft = await readTerm(payload, { siteId: state.siteId, model: 'categories', slug: 'destinos' })
    assert.equal((beforeDraft as { children: { slug: string }[] }).children.map(child => child.slug).join(), 'sur', 'the published child is listed')
    assert.equal(await status(call(editor, 'categories', step('edit', state.published, { defaultProfile: 'tour' }))), 400)
    const edited = await call(editor, 'categories', step('edit', state.published, { seoDescription: 'Revisión posterior a la retirada' }))
    assert.equal(await stored(edited.version), null, 'a new version does not persist the retired value')
    assert.equal(await stored(state.published.version), 'destination', 'the published historical version keeps its value')
    assert.deepEqual(await readTerm(payload, { siteId: state.siteId, model: 'categories', slug: 'destinos' }), beforeDraft, 'a draft does not change the public read')
    await call(editor, 'categories', step('submit', edited)); await call(reviewer, 'categories', step('approve', edited))
    assert.equal((await call(publisher, 'categories', step('publish', edited))).state, 'published')
    assert.equal((await readTerm(payload, { siteId: state.siteId, model: 'categories', slug: 'destinos' }) as { slug: string }).slug, 'destinos')
    // 5. A page created in the historical category keeps the generic profile.
    const fresh = await call(editor, 'pages', { action: 'create', siteId: state.siteId, content: { title: 'Lago', slug: 'lago', primaryCategory: Number(state.published.id) } })
    const freshVersion = (await payload.findVersions({ collection: 'pages', where: { parent: { equals: fresh.id } }, sort: '-id', limit: 1, overrideAccess: true, depth: 0 })).docs[0]
    assert.equal(Reflect.get(freshVersion.version, 'pageKind'), 'generic', 'no profile is suggested by the historical category')
    console.log('Retired suggested profile: historical digests, approvals, publications and public reads still verify; new versions never persist it')
  }
} finally {
  await owner.end()
  await payload.destroy()
}
