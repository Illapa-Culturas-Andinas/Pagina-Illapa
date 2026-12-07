/** TER-37/38/42 · Page profiles, profile data, policies by profile and category
 * configuration through the real editorial command, PostgreSQL authority and
 * public reads. The CMS runs as illapa_app; a separate owner connection is used
 * only to probe the database invariants the runtime role cannot bypass.
 * Disposable databases only; synthetic content.
 *
 *   DATABASE_URL=<illapa_app>  CMS_TEST_OWNER_DATABASE_URL=<illapa_owner>  payload run test/profiles.integration.ts
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { APIError, createLocalReq, getPayload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { fingerprint, verifiesFingerprint } from '../src/editorial/fingerprint'
import { PublicReadError, readPublicContent } from '../src/public/v1'
import { readPublicPageV2 } from '../src/public/v2'
import { workspace } from '../src/editorial/workspace'

const database = new URL(process.env.DATABASE_URL ?? '')
assert.equal(database.username, 'illapa_app')
assert.match(database.pathname, /^\/illapa_(disposable_[a-f0-9]{32}|profiles_test)$/, 'disposable database required')
const ownerURL = new URL(process.env.CMS_TEST_OWNER_DATABASE_URL ?? '')
assert.equal(ownerURL.username, 'illapa_owner')
assert.equal(ownerURL.pathname, database.pathname)

const payload = await getPayload({ config })
const { pg } = payload.db as unknown as { pg: { Pool: new (options: { connectionString: string; max: number }) => typeof payload.db.pool } }
const owner = new pg.Pool({ connectionString: ownerURL.toString(), max: 2 })
const realm = 'prof-' + randomUUID().slice(0, 8)
const password = 'disposable-profiles-password-' + realm
const status = async (promise: Promise<unknown>) => { try { await promise; return 200 } catch (error) {
  return error instanceof APIError || error instanceof PublicReadError ? error.status : 500 } }
const message = async (promise: Promise<unknown>) => { try { await promise; return '' } catch (error) { return (error as Error).message } }
const sqlCode = async (promise: Promise<unknown>) => { try { await promise; return 'ok' } catch (error) { return String(Reflect.get(error as object, 'code')) } }
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
const seo = (title: string) => ({ title, description: 'Descripción sintética de ' + title, indexIntent: 'noindex' })
const base = (title: string, slug: string) => ({ title, slug, summary: 'Resumen ' + title, body: rich('Cuerpo ' + title), seo: seo(title) })
const tourData = (identity: string) => ({ productIdentity: identity, durationDays: 4, difficulty: 'moderate',
  itinerary: [{ stage: 1, title: 'Cusco', description: rich('Llegada') }, { stage: 2, title: 'Camino', description: rich('Ascenso') }],
  inclusions: [{ item: 'Guía' }], faq: [{ question: '¿Altitud?', answer: '4200 m' }],
  cta: { label: 'Reservar', commercialReference: 'CRM-' + identity, verificationEvidence: 'Contrato 2026' } })

try {
  assert.equal((await payload.db.pool.query('SELECT current_user AS u')).rows[0].u, 'illapa_app')
  const existing = (await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
  const admin = { ...(existing ?? await provisionAdministrator(payload, `${realm}-admin@example.test`, password)), collection: 'users' as const }
  const person = async (name: string) => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false,
    data: { email: `${realm}-${name}@example.test`, password, role: 'member' } }), collection: 'users' as const })
  const [editor, reviewer, second, publisher] = [await person('editor'), await person('reviewer'), await person('second'), await person('publisher')]
  const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false,
    data: { siteId: `${realm}-es`, name: 'Perfiles ES', primaryLocale: 'es', market: 'global', status: 'active' } })
  const other = await payload.create({ collection: 'sites', user: admin, overrideAccess: false,
    data: { siteId: `${realm}-pt`, name: 'Perfiles PT', primaryLocale: 'pt', market: 'global', status: 'active' } })
  for (const target of [site, other]) for (const [user, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [second, 'reviewer'], [publisher, 'publisher']] as const) {
    await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: target.id, role } })
  }
  const call = async (user: TypedUser, slug: 'pages' | 'categories', input: object) => {
    const fields: readonly string[] = payload.collections[slug].config.custom?.illapaEditorial.contentFields
    return editorialCommand(await createLocalReq({ user }, payload), slug, fields, input) as Promise<{ id: string; version: string; state: string }>
  }
  const step = (name: string, doc: { id: string; version: string }, content?: object) => ({ action: name, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
  const publish = async (slug: 'pages' | 'categories', doc: { id: string; version: string }) => {
    await call(editor, slug, step('submit', doc)); await call(reviewer, slug, step('approve', doc)); return call(publisher, slug, step('publish', doc))
  }
  const create = (content: object, target = site) => call(editor, 'pages', { action: 'create', siteId: target.siteId, content })
  const version = async (id: string) => (await payload.findVersions({ collection: 'pages', where: { parent: { equals: id } }, sort: '-id', limit: 1, overrideAccess: true, depth: 0 })).docs[0]

  // 1. A tour is created and edited from Páginas with its specialised data.
  const draft = await create({ ...base('Camino Inca', 'camino-inca'), pageKind: 'tour', profileData: { durationDays: 4 } })
  assert.match(await message(call(editor, 'pages', step('submit', draft))), /profileData\.productIdentity es obligatorio/, 'a draft may be incomplete; a submission may not')
  const unknown = await status(call(editor, 'pages', step('edit', draft, { profileData: { ...tourData('INCA-4D'), html: '<iframe src="x">' } })))
  assert.equal(unknown, 400, 'unknown profile keys are rejected')
  assert.equal(await status(call(editor, 'pages', step('edit', draft, { profileData: { ...tourData('INCA-4D'), durationDays: 0 } }))), 400)
  assert.equal(await status(call(editor, 'pages', step('edit', draft, { profileData: { ...tourData('INCA-4D'), itinerary: [{ stage: 1, title: 'x', description: '<p>html</p>' }] } }))), 400)
  const edited = await call(editor, 'pages', step('edit', draft, { profileData: tourData('INCA-4D') }))
  const tourVersion = await version(edited.id)
  assert.equal(tourVersion.version.profileVersion, 1)
  assert.equal((tourVersion.version.profileData as Record<string, unknown>).durationDays, 4)
  assert.equal(await status(call(editor, 'pages', step('edit', edited, { pageKind: 'generic', profileData: null }))), 409, 'product identity is stable')
  const tour = await publish('pages', edited)
  assert.equal(tour.state, 'published')
  const fields: readonly string[] = payload.collections.pages.config.custom?.illapaEditorial.contentFields
  const evidence = (await payload.db.pool.query('SELECT content_hash, fingerprint_algorithm FROM editorial_revisions WHERE collection = $1 AND document_id = $2 AND version_id = $3',
    ['pages', tour.id, tour.version])).rows[0]
  const published = await version(tour.id)
  assert.ok(verifiesFingerprint(published.version, fields, site.id, evidence), 'profile data is part of the approved digest')
  assert.notEqual(fingerprint({ ...published.version, profileData: { ...(published.version.profileData as object), durationDays: 5 } }, fields, site.id), evidence.content_hash)
  assert.equal(await status(readPublicContent(payload, site.siteId, '/camino-inca/')), 404, 'v1 does not represent a new profile')
  const publicTour = await readPublicPageV2(payload, site.siteId, '/camino-inca/')
  assert.equal(publicTour.pathname, '/camino-inca/')
  assert.equal(publicTour.profile?.data.durationDays, 4)
  assert.equal(publicTour.profile?.version, 1)
  assert.equal(Object.hasOwn(publicTour.profile?.data ?? {}, 'productIdentity'), false)
  // Published product identities are unique per site in PostgreSQL as well.
  // (as for Tours, the index also covers the row Payload writes when the page is created).
  assert.equal(await status(create({ ...base('Camino Inca bis', 'camino-inca-bis'), pageKind: 'tour', profileData: tourData('INCA-4D') })), 400)
  assert.equal((await payload.db.pool.query("SELECT count(*)::int AS n FROM pages WHERE site_id = $1 AND profile_data->>'productIdentity' = 'INCA-4D'", [site.id])).rows[0].n, 1)

  // 2. Every specialised profile, end to end.
  const destinationParent = await create({ ...base('Perú', 'peru'), pageKind: 'destination', profileData: { geographicDescription: 'País andino' } })
  await publish('pages', destinationParent)
  let destinationChild: { id: string; version: string } | undefined
  for (const [kind, slug, data] of [
    ['destination', 'cusco', { geographicDescription: 'Valle andino', parent: Number(destinationParent.id) }],
    ['experience', 'ceramica', { activityIdentity: 'TALLER-1' }],
    ['article', 'guia-cusco', { primaryTopic: 'Cusco', searchIntent: 'informativa', authorName: 'Redacción', editorialKind: 'guide',
      sources: [{ label: 'Fuente', url: 'https://example.org/fuente', consultedAt: '2026-11-01' }], reviewedAt: '2026-11-02' }],
  ] as const) {
    const page = await create({ ...base(kind, slug), pageKind: kind, profileData: data })
    assert.equal((await publish('pages', page)).state, 'published', kind)
    if (kind === 'destination') destinationChild = page
  }
  assert.ok(destinationChild)
  const childReview = await call(editor, 'pages', step('edit', destinationChild, { summary: 'Resumen geográfico actualizado' }))
  await call(editor, 'pages', step('submit', childReview))
  const savedParent = await call(editor, 'pages', step('edit', destinationParent, { pageKind: 'generic', profileData: null }))
  await call(reviewer, 'pages', step('approve', childReview))
  await call(publisher, 'pages', step('publish', childReview))
  const beforeParentPublication = await readPublicPageV2(payload, site.siteId, '/cusco/')
  assert.deepEqual(beforeParentPublication.profile?.data.parent, { pathname: '/peru/', title: 'Perú' }, 'a parent draft cannot change a published geographic reference')
  await publish('pages', savedParent)
  const afterParentPublication = await readPublicPageV2(payload, site.siteId, '/cusco/')
  assert.equal(afterParentPublication.profile?.data.parent, undefined, 'an incompatible published parent removes only the auxiliary relation')
  assert.equal(await status(create({ ...base('Genérica', 'generica-datos'), pageKind: 'generic', profileData: { durationDays: 1 } })), 400)
  // A page reference of another site is refused like any cross-site reference.
  const foreign = await create({ ...base('Destino PT', 'destino-pt'), pageKind: 'destination', profileData: { geographicDescription: 'Lisboa' } }, other)
  assert.equal(await status(create({ ...base('Cruce', 'cruce'), pageKind: 'destination', profileData: { geographicDescription: 'x', parent: Number(foreign.id) } })), 400)

  // 3. Declarative profile: a closed, typed definition created from the CMS.
  const definition = await payload.create({ collection: 'declarative-definitions', user: admin, overrideAccess: false, data: { site: site.id, key: 'ficha-tecnica',
    version: 1, label: 'Ficha técnica', attributes: [{ key: 'altitude', label: 'Altitud', type: 'integer', required: true, min: 0, max: 9000, isPublic: true },
      { key: 'season', label: 'Temporada', type: 'select', required: false, options: 'seca\nlluviosa', isPublic: false }] } as never })
  const foreignDefinition = await payload.create({ collection: 'declarative-definitions', user: admin, overrideAccess: false, data: { site: other.id, key: 'ficha-tecnica',
    version: 1, label: 'Ficha PT', attributes: [{ key: 'altitude', label: 'Altitude', type: 'integer', required: true, isPublic: false }] } as never })
  const declarative = await create({ ...base('Montaña', 'montana'), pageKind: 'declarative', profileDefinition: definition.id, profileData: { altitude: 4200, season: 'seca' } })
  assert.equal((await version(declarative.id)).version.profileVersion, 1)
  assert.equal(await status(create({ ...base('Montaña 2', 'montana-2'), pageKind: 'declarative', profileDefinition: definition.id, profileData: { altitude: 9500 } })), 400)
  assert.equal(await status(create({ ...base('Montaña 3', 'montana-3'), pageKind: 'declarative', profileDefinition: foreignDefinition.id, profileData: { altitude: 1 } })), 400)
  assert.equal(await status(create({ ...base('Montaña 4', 'montana-4'), pageKind: 'tour', profileDefinition: definition.id })), 400)
  assert.equal((await publish('pages', declarative)).state, 'published')
  assert.equal((await readPublicPageV2(payload, site.siteId, '/montana/')).profile, undefined, 'a declarative definition is private without governed exposure')
  const governor = { ...await payload.create({ collection: 'users', user: admin, overrideAccess: false,
    data: { email: `${realm}-governor@example.test`, password, role: 'administrator' } }), collection: 'users' as const }
  await payload.create({ collection: 'declarative-exposures', user: governor, overrideAccess: false,
    data: { definition: definition.id, decision: 'enable', reason: 'Independent exposure of this exact profile version' } })
  const publicDefinition = await readPublicPageV2(payload, site.siteId, '/montana/')
  assert.deepEqual(publicDefinition.profile?.data, { altitude: 4200 }, 'exposure never includes private attributes')
  await payload.create({ collection: 'declarative-exposures', user: governor, overrideAccess: false,
    data: { definition: definition.id, decision: 'disable', reason: 'Revoke public profile data' } })
  assert.equal((await readPublicPageV2(payload, site.siteId, '/montana/')).profile, undefined, 'revocation applies on the next read without republishing the page')

  // 4. PostgreSQL mirrors the shape and same-site rules (owner probes bypass only the application).
  assert.equal(await sqlCode(owner.query('UPDATE pages SET profile_definition_id = $1 WHERE id = $2', [foreignDefinition.id, declarative.id])), '23503')
  assert.equal(await sqlCode(owner.query("UPDATE pages SET profile_data = '[]'::jsonb WHERE id = $1", [tour.id])), '23514')
  assert.equal(await sqlCode(owner.query('UPDATE pages SET profile_definition_id = $1 WHERE id = $2', [definition.id, tour.id])), '23514')

  // 5. Policies by profile: site × collection × profile, profile first, collection otherwise.
  const policy = (data: object) => payload.create({ collection: 'editorial-policies', user: admin, overrideAccess: false, data: { siteKey: site.siteId, model: 'pages', ...data } as never })
  const general = await policy({ revision: 1, reviewers: 1 })
  assert.equal(await status(policy({ profile: 'tour', revision: 2, reviewers: 2 })), 409, 'revisions are consecutive per scope')
  assert.notEqual(await status(policy({ profile: 'tours', revision: 1, reviewers: 2 })), 200, 'unknown profile keys are refused')
  assert.notEqual(await status(payload.create({ collection: 'editorial-policies', user: admin, overrideAccess: false,
    data: { siteKey: site.siteId, model: 'articles', profile: 'tour', revision: 1, reviewers: 1 } as never })), 200, 'profiles scope only Páginas')
  const tourPolicy = await policy({ profile: 'tour', revision: 1, reviewers: 2 })
  const declarativePolicy = await policy({ profile: 'declarative:ficha-tecnica', revision: 1, reviewers: 1, independentPublisher: true })
  // The governance trigger (consecutive revision per scope) and the scope index both refuse it.
  assert.equal(await sqlCode(owner.query(`INSERT INTO editorial_policies (site_key, model, profile, revision, reviewers, actor)
    VALUES ($1, 'pages', 'tour', 1, 1, $2)`, [site.siteId, admin.id])), '23514', 'one revision per scope in PostgreSQL')
  assert.equal(await sqlCode(owner.query(`INSERT INTO editorial_policies (site_key, model, profile, revision, reviewers, actor)
    VALUES ($1, 'pages', 'tour', 3, 1, $2)`, [site.siteId, admin.id])), '23514', 'consecutive per scope in PostgreSQL')
  assert.equal((await owner.query("SELECT indexdef FROM pg_indexes WHERE indexname = 'editorial_policies_scope_revision_uidx'")).rows.length, 1)
  const current = async (profile: string | null) => (await payload.db.pool.query('SELECT illapa_current_policy($1, $2, $3) AS id', [site.siteId, 'pages', profile])).rows[0].id
  assert.equal(await current('tour'), tourPolicy.id)
  assert.equal(await current('article'), general.id)
  assert.equal(await current(null), general.id)
  assert.equal(await current('declarative:ficha-tecnica'), declarativePolicy.id)
  const reviewedTour = await create({ ...base('Salkantay', 'salkantay'), pageKind: 'tour', profileData: tourData('SALK-5D') })
  await call(editor, 'pages', step('submit', reviewedTour))
  const submitted = (await payload.db.pool.query("SELECT policy_id FROM editorial_events WHERE collection = 'pages' AND document_id = $1 AND action = 'submit' ORDER BY id DESC LIMIT 1", [reviewedTour.id])).rows[0]
  assert.equal(submitted.policy_id, tourPolicy.id, 'the tour submission fixes the tour policy')
  assert.equal((await call(reviewer, 'pages', step('approve', reviewedTour))).state, 'in-review', 'the tour policy requires two reviewers')
  assert.equal((await call(second, 'pages', step('approve', reviewedTour))).state, 'approved')
  const generic = await create({ ...base('Nosotros', 'nosotros'), pageKind: 'institutional' })
  await call(editor, 'pages', step('submit', generic))
  assert.equal((await payload.db.pool.query("SELECT policy_id FROM editorial_events WHERE collection = 'pages' AND document_id = $1 AND action = 'submit'", [generic.id])).rows[0].policy_id, general.id)
  assert.equal((await call(reviewer, 'pages', step('approve', generic))).state, 'approved', 'other profiles inherit the policy of Páginas')
  // The submission trigger applies the same scope: a submission naming the collection policy for a tour is refused.
  const other1 = await create({ ...base('Lares', 'lares'), pageKind: 'tour', profileData: tourData('LARES-3D') })
  assert.equal(await sqlCode(owner.query(`INSERT INTO editorial_events (collection, document_id, version_id, actor_id, action, policy_id)
    VALUES ('pages', $1, $2, $3, 'submit', $4)`, [other1.id, other1.version, editor.id, general.id])), '23514')
  // Direct publication follows the effective policy of the profile.
  await policy({ profile: 'experience', revision: 1, reviewers: 1, allowDirect: true, directProfiles: [] })
  const direct = async (profile: string) => (await payload.db.pool.query('SELECT illapa_direct_policy($1, $2, $3) AS id', [site.id, 'pages', profile])).rows[0].id
  assert.ok(await direct('experience'))
  assert.equal(await direct('tour'), null)

  // 6. Categories: the suggested profile is retired (corrección funcional
  // 07-12-2026); landing page and route of a category landing page remain.
  const retired = call(editor, 'categories', { action: 'create', siteId: site.siteId, content: { title: 'Retirado', slug: 'retirado', defaultProfile: 'destination' } })
  assert.equal(await status(retired), 400, 'a category no longer accepts a suggested profile')
  assert.match(await message(call(editor, 'categories', { action: 'create', siteId: site.siteId, content: { title: 'Retirado', slug: 'retirado', defaultProfile: null } })),
    /perfil sugerido.*se retiró/i, 'even an empty suggested profile is refused: the field is not part of the category form')
  const destinos = await call(editor, 'categories', { action: 'create', siteId: site.siteId, content: { title: 'Destinos', slug: 'destinos',
    seoTitle: 'Destinos del Perú', seoDescription: 'Destinos sintéticos' } })
  await publish('categories', destinos)
  const categoryVersion = (await payload.findVersions({ collection: 'categories', where: { parent: { equals: destinos.id } }, sort: '-id', limit: 1, overrideAccess: true, depth: 0 })).docs[0]
  assert.equal(Reflect.get(categoryVersion.version, 'defaultProfile') ?? null, null, 'new category versions never persist a suggested profile')
  const plain = await create({ ...base('Lago', 'lago'), primaryCategory: Number(destinos.id) })
  assert.equal((await version(plain.id)).version.pageKind, 'generic', 'a category never imposes a profile on a new page')
  const suggested = await create({ ...base('Puno', 'puno'), pageKind: 'destination', primaryCategory: Number(destinos.id), profileData: { geographicDescription: 'Altiplano' } })
  assert.equal((await version(suggested.id)).version.pageKind, 'destination', 'the profile is chosen on the page')
  assert.equal((await version(suggested.id)).version.pathname, '/destinos/puno/')
  // The editorial workspace no longer projects the retired field or a category→profile map.
  const panel = async (collection: string) => (await (await workspace(await createLocalReq({ user: editor,
    urlSuffix: `/editorial/workspace?siteId=${site.siteId}&collection=${collection}&id=${collection === 'pages' ? plain.id : destinos.id}` }, payload))).json()) as Record<string, unknown>
  const categoryPanel = await panel('categories')
  assert.ok(!(categoryPanel.fields as { name?: string }[]).some(field => field.name === 'defaultProfile'), 'the category form has no suggested profile')
  assert.ok(!(categoryPanel.documents as Record<string, unknown>[]).some(doc => 'defaultProfile' in doc), 'category documents do not project the retired field')
  assert.ok(!('categoryProfiles' in await panel('pages')), 'the Pages editor receives no category profile suggestions')
  const landing = await create({ ...base('Destinos', 'landing'), pageKind: 'category-landing', primaryCategory: Number(destinos.id) })
  assert.equal((await version(landing.id)).version.pathname, '/destinos/', 'a category landing page takes the category route')
  assert.equal(await status(create({ ...base('Otra', 'otra'), pageKind: 'category-landing', primaryCategory: Number(destinos.id) })), 409, 'one landing page per category')
  assert.equal(await status(create({ ...base('Choque', 'destinos'), pageKind: 'generic' })), 409, 'other pages still cannot take a category route')
  const named = await call(editor, 'categories', step('edit', destinos, { landingPage: Number(suggested.id) })).catch(error => error)
  assert.ok(named instanceof APIError && named.status === 400, 'only a category landing page can be named')
  const category = await call(editor, 'categories', step('edit', destinos, { landingPage: Number(landing.id) }))
  await call(editor, 'categories', step('submit', category)); await call(reviewer, 'categories', step('approve', category))
  assert.equal(await status(call(publisher, 'categories', step('publish', category))), 409, 'the landing page must be published first')
  await publish('pages', landing)
  assert.equal((await call(publisher, 'categories', step('publish', category))).state, 'published')
  assert.equal((await payload.db.pool.query('SELECT landing_page_id, seo_title FROM categories WHERE id = $1', [destinos.id])).rows[0].landing_page_id, Number(landing.id))
  const v2 = await readPublicPageV2(payload, site.siteId, '/destinos/') as { pathname: string }
  assert.equal(v2.pathname, '/destinos/')
  console.log('TER-37 profiles: specialised and declarative profiles, policies by profile, category configuration and PostgreSQL invariants verified')
} finally {
  await owner.end()
  await payload.destroy()
}
