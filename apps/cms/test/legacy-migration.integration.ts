/** TER-37/38 · ADR-007 M2/M4 on a POPULATED disposable database, in phases
 * (LEGACY_PHASE). Synthetic content only. Runtime phases run as illapa_app,
 * migration phases as the schema owner, as in production:
 *
 *   seed       (app)    two sites with tours, destinations (parent hierarchy),
 *                       experiences, articles, governed media, categories, tags,
 *                       cross references, a route change (historical `previous`
 *                       claim), a newer draft, a draft-only tour and a native page
 *                       referencing a tour; records the public v1 output and the
 *                       approved evidence.
 *   schema     (owner)  down/up of the TER-37 migrations on that populated data:
 *                       approved evidence and digests are unchanged.
 *   apply      (owner)  plan; an interrupted apply leaves nothing; apply; apply
 *                       again (idempotent); evidence, routes and map checked.
 *   runtime    (app)    v1 identical to the seed; former collections read-only in
 *                       the application and in PostgreSQL; a migrated tour is
 *                       edited and republished from Páginas.
 *   rollback   (owner)  site A (republished page) is refused; site B returns to
 *                       its former owners; B is applied again reusing its pages.
 *   final      (app)    site B v1 identical after rollback and re-apply.
 */
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { APIError, createLocalReq, getPayload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { transitionMedia, uploadMedia } from '../src/media/commands'
import { PublicReadError, readPublicContent } from '../src/public/v1'
import { transactionReadContext } from '../src/public/snapshot'
import { readPublicPageV2 } from '../src/public/v2'
import { verifiesFingerprint } from '../src/editorial/fingerprint'
import { applyLegacyMigration, planLegacyMigration, publicBaseline, reconcile, rollbackLegacyMigration } from '../src/migration/legacy/runner'
import * as profiles from '../src/migrations/20261207_010000_profiles'
import * as identity from '../src/migrations/20261207_010100_profile_identity'
import * as legacyMap from '../src/migrations/20261207_020000_legacy_content_map'
import * as cutover from '../src/migrations/20261207_030000_legacy_cutover'

type State = { realm: string; sites: { a: string; b: string }; migrationActors: { admin: number; member: number; reviewer: number }; routes: Record<string, string[]>; v1: Record<string, unknown>
  revisions: { collection: string; document_id: string; version_id: string; content_hash: string }[]; pageIds?: Record<string, string[]>; tourA?: string; tourPathA?: string }
const phase = process.env.LEGACY_PHASE ?? ''
const statePath = process.env.LEGACY_STATE ?? ''
assert.ok(['seed', 'schema', 'apply', 'runtime', 'rollback', 'final', 'copied-publish', 'copied-rollback'].includes(phase), 'LEGACY_PHASE')
assert.ok(statePath, 'LEGACY_STATE')
const database = new URL(process.env.DATABASE_URL ?? '')
assert.match(database.pathname, /^\/illapa_disposable_[a-f0-9]{32}$/, 'disposable database required')
assert.equal(database.username, ['schema', 'apply', 'rollback', 'copied-rollback'].includes(phase) ? 'illapa_owner' : 'illapa_app')
const payload = await getPayload({ config })
const load = (): State => JSON.parse(readFileSync(statePath, 'utf8'))
const save = (state: State) => writeFileSync(statePath, JSON.stringify(state, null, 2))
const selectedActor = (state: State, siteId: string) => ({ actorId: siteId === state.sites.a ? state.migrationActors.member : state.migrationActors.admin })
const rich = (text: string, link?: { relationTo: string; value: number }) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '',
  children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' },
    ...(link ? [{ type: 'link', version: 3, direction: null, format: '', indent: 0, fields: { linkType: 'internal', newTab: false, doc: link }, children: [{ type: 'text', version: 1, text: ' enlace', format: 0, detail: 0, mode: 'normal', style: '' }] }] : [])] }] } })
const seo = (title: string) => ({ title, description: 'Descripción sintética de ' + title, indexIntent: 'index' })
const status = async (promise: Promise<unknown>) => { try { await promise; return 200 } catch (error) { return error instanceof APIError ? error.status : String(Reflect.get(error as object, 'code') ?? 500) } }
const evidenceRows = async () => (await payload.db.pool.query(`SELECT collection, document_id, version_id, content_hash FROM editorial_revisions
  ORDER BY collection, document_id, version_id`)).rows as State['revisions']
const v1Of = async (siteId: string, pathname: string) => { try { return await readPublicContent(payload, siteId, pathname) } catch (error) { return { status: Reflect.get(error as object, 'status') } } }

async function actors(realm: string) {
  const find = async (name: string) => ({ ...(await payload.find({ collection: 'users', where: { email: { equals: `${realm}-${name}@example.test` } }, overrideAccess: true, depth: 0, limit: 1 })).docs[0], collection: 'users' as const })
  return { editor: await find('editor'), reviewer: await find('reviewer'), publisher: await find('publisher') }
}
async function caller(realm: string) {
  const { editor, reviewer, publisher } = await actors(realm)
  const call = async (user: TypedUser, slug: string, input: object) => {
    const fields = payload.collections[slug as 'pages'].config.custom?.illapaEditorial?.contentFields
    return editorialCommand(await createLocalReq({ user }, payload), slug, fields, input) as Promise<{ id: string; version: string; state: string }>
  }
  const step = (name: string, doc: { id: string; version: string }, content?: object) => ({ action: name, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
  const publish = async (slug: string, doc: { id: string; version: string }) => {
    await call(editor, slug, step('submit', doc)); await call(reviewer, slug, step('approve', doc)); return call(publisher, slug, step('publish', doc))
  }
  return { editor, reviewer, publisher, call, step, publish }
}

try {
  if (phase === 'seed') {
    const realm = 'legacy-' + randomUUID().slice(0, 8)
    const password = 'disposable-legacy-password-' + realm
    const existing = (await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
    const admin = { ...(existing ?? await provisionAdministrator(payload, `${realm}-admin@example.test`, password)), collection: 'users' as const }
    for (const name of ['editor', 'reviewer', 'publisher']) await payload.create({ collection: 'users', user: admin, overrideAccess: false, data: { email: `${realm}-${name}@example.test`, password, role: 'member' } })
    const { editor, reviewer, publisher, call, step, publish } = await caller(realm)
    const sites = { a: `${realm}-a`, b: `${realm}-b` }
    const state: State = { realm, sites, migrationActors: { admin: Number(admin.id), member: Number(editor.id), reviewer: Number(reviewer.id) }, routes: {}, v1: {}, revisions: [] }
    for (const siteId of Object.values(sites)) {
      const site = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId, name: siteId, primaryLocale: 'es', market: 'global', status: 'active' } })
      for (const [user, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
        await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: site.id, role } })
      }
      // Governed image, uploaded and published through TER-11.
      const form = new FormData()
      for (const [key, value] of Object.entries({ siteId, title: 'Montaña ' + siteId, alt: 'Montaña andina', rightsHolder: 'Fixture', license: 'Test only', rightsEvidence: 'Generated fixture' })) form.set(key, value)
      const bytes = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 20, g: 120, b: 90 } } }).png().toBuffer()
      form.set('file', new File([new Uint8Array(bytes)], 'fixture.png', { type: 'image/png' }))
      await payload.db.pool.query("UPDATE media_upload_windows SET opened_at=now()-interval '2 minutes' WHERE actor_id=$1", [editor.id])
      const media = await uploadMedia(await createLocalReq({ user: editor }, payload), form) as { id: number; revision: string }
      for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) await transitionMedia(await createLocalReq({ user }, payload), media.id, media.revision, action)
      const category = await call(editor, 'categories', { action: 'create', siteId, content: { title: 'Aventura', slug: 'aventura' } }); await publish('categories', category)
      const tag = await call(editor, 'tags', { action: 'create', siteId, content: { title: 'Andes', slug: 'andes' } }); await publish('tags', tag)
      const create = (slug: string, content: object) => call(editor, slug, { action: 'create', siteId, content })
      const common = (title: string, pathname: string) => ({ title, summary: 'Resumen de ' + title, body: rich('Cuerpo de ' + title), pathname, seo: seo(title) })
      const peru = await create('destinations', { ...common('Perú', '/destinos/peru/'), geographicDescription: 'País andino' }); await publish('destinations', peru)
      const cusco = await create('destinations', { ...common('Cusco', '/destinos/peru/cusco/'), geographicDescription: 'Ciudad imperial', parent: Number(peru.id),
        mediaReferences: [{ asset: media.id, usage: 'hero', alt: 'Cusco', rightsEvidence: 'Generated fixture' }] }); await publish('destinations', cusco)
      const tourContent = (title: string) => ({ ...common(title, '/tours/inca/'), productIdentity: 'INCA-' + siteId, durationDays: 4, difficulty: 'moderate',
        body: rich('Ruta hacia', { relationTo: 'destinations', value: Number(cusco.id) }),
        itinerary: [{ stage: 1, title: 'Cusco', description: rich('Llegada') }, { stage: 2, title: 'Camino', description: rich('Ascenso', { relationTo: 'destinations', value: Number(peru.id) }) }],
        inclusions: [{ item: 'Guía' }, { item: 'Entradas' }], exclusions: [{ item: 'Vuelos' }], faq: [{ question: '¿Altitud?', answer: '4200 m' }],
        cta: { label: 'Reservar', commercialReference: 'CRM-1', verificationEvidence: 'Contrato 2026' },
        destinations: [Number(cusco.id), Number(peru.id)], categories: [Number(category.id)], tags: [Number(tag.id)],
        highlights: [{ target: { relationTo: 'destinations', value: Number(peru.id) }, caption: 'País' }],
        mediaReferences: [{ asset: media.id, usage: 'hero', alt: 'Inca', rightsEvidence: 'Generated fixture' }] })
      let tour = await create('tours', tourContent('Camino Inca'))
      tour = await publish('tours', tour)
      // A reviewed URL change leaves /tours/inca/ as a historical reservation of the tour.
      tour = await call(editor, 'tours', step('edit', tour, { pathname: '/tours/camino-inca/', routeChange: { reason: 'Nombre comercial', decision: 'replace', note: 'Sin enlaces externos' } }))
      tour = await publish('tours', tour)
      await call(editor, 'tours', step('edit', tour, { title: 'Camino Inca (borrador)' }))
      const experience = await create('experiences', { ...common('Cerámica', '/experiencias/ceramica/'), activityIdentity: 'TALLER-1', tours: [Number(tour.id)] }); await publish('experiences', experience)
      for (const sourceState of ['in-review', 'approved', 'rejected']) {
        const pending = await create('experiences', { ...common(`Estado ${sourceState}`, `/experiencias/${sourceState}/`), activityIdentity: `STATE-${sourceState}` })
        await call(editor, 'experiences', step('submit', pending))
        if (sourceState === 'approved') await call(reviewer, 'experiences', step('approve', pending))
        if (sourceState === 'rejected') await call(reviewer, 'experiences', step('reject', pending))
      }
      const article = await create('articles', { ...common('Guía de Cusco', '/blog/guia-cusco/'), primaryTopic: 'Cusco', searchIntent: 'informativa', authorName: 'Redacción',
        editorialKind: 'guide', sources: [{ label: 'Fuente', url: 'https://example.org/fuente', consultedAt: '2026-11-01T00:00:00.000Z' }], reviewedAt: '2026-11-02T00:00:00.000Z',
        tours: [Number(tour.id)], destinations: [Number(cusco.id)], contextualLinks: [{ label: 'Tour', target: { relationTo: 'tours', value: Number(tour.id) } }] })
      await publish('articles', article)
      await create('tours', { ...common('Salkantay', '/tours/salkantay/'), productIdentity: 'SALK-' + siteId, durationDays: 5 })
      const native = await create('pages', { ...common('Nosotros', '/nosotros/'), pageKind: 'institutional', tours: [Number(tour.id)],
        sections: [{ blockType: 'prose', heading: 'Quiénes somos', body: rich('Equipo', { relationTo: 'tours', value: Number(tour.id) }) }] })
      await publish('pages', native)
      state.routes[siteId] = ['/destinos/peru/', '/destinos/peru/cusco/', '/tours/camino-inca/', '/tours/inca/', '/experiencias/ceramica/', '/blog/guia-cusco/', '/nosotros/', '/tours/salkantay/']
      for (const pathname of state.routes[siteId]) state.v1[siteId + pathname] = await v1Of(siteId, pathname)
      assert.equal((state.v1[siteId + '/tours/camino-inca/'] as { collection: string }).collection, 'tours')
      assert.ok(((state.v1[siteId + '/destinos/peru/cusco/'] as { breadcrumbs: unknown[] }).breadcrumbs).length >= 2)
    }
    state.revisions = await evidenceRows()
    save(state)
    console.log(`legacy seed: ${state.revisions.length} approved or draft revisions, ${Object.keys(state.v1).length} v1 routes recorded`)
  }

  if (phase === 'schema') {
    const state = load()
    assert.equal(process.env.ILLAPA_ALLOW_DESTRUCTIVE_DOWN, 'disposable-only')
    const req = await createLocalReq({}, payload)
    const each = async (step: (args: { db: typeof payload.db.drizzle; payload: typeof payload; req: typeof req }) => Promise<void>) => {
      // One transaction per migration step, as `payload migrate` runs them.
      const id = await payload.db.beginTransaction()
      const local = await createLocalReq({}, payload); local.transactionID = id!
      try { await step({ db: payload.db.sessions![id!].db as typeof payload.db.drizzle, payload, req: local }); await payload.db.commitTransaction(id!) }
      catch (error) { await payload.db.rollbackTransaction(id!); throw error }
    }
    for (const step of [cutover.down, legacyMap.down, identity.down, profiles.down]) await each(step as never)
    assert.equal((await payload.db.pool.query("SELECT to_regclass('legacy_content_map') AS t")).rows[0].t, null)
    assert.deepEqual(await evidenceRows(), state.revisions, 'evidence unchanged after down')
    for (const step of [profiles.up, identity.up, legacyMap.up, cutover.up]) await each(step as never)
    assert.deepEqual(await evidenceRows(), state.revisions, 'evidence unchanged after up')
    // Every recorded revision still verifies with the new (absent) profile fields.
    for (const row of state.revisions) {
      const fields = payload.collections[row.collection as 'pages'].config.custom?.illapaEditorial?.contentFields
      const native = (await payload.findVersions({ collection: row.collection as 'pages', where: { id: { equals: row.version_id } }, overrideAccess: true, depth: 0, limit: 1 })).docs[0]
      const evidence = (await payload.db.pool.query('SELECT site_id, content_hash, fingerprint_algorithm FROM editorial_revisions WHERE collection=$1 AND document_id=$2 AND version_id=$3',
        [row.collection, row.document_id, row.version_id])).rows[0]
      const kind = ['categories', 'tags'].includes(row.collection) ? 'taxonomy' as const : undefined
      assert.ok(native && verifiesFingerprint(native.version, fields, Number(evidence.site_id), evidence, kind), `${row.collection} ${row.document_id}@${row.version_id}`)
    }
    void req
    console.log(`TER-37 schema down/up on populated data: ${state.revisions.length} revisions identical and verifying`)
  }

  if (phase === 'apply') {
    const state = load()
    const { a, b } = state.sites
    const unavailable = new PublicReadError(503)
    const unavailableRead = { ...transactionReadContext(payload, await createLocalReq({}, payload), payload.db.drizzle),
      checkBudget: async () => { throw unavailable } }
    await assert.rejects(publicBaseline(payload, a, ['/diagnostic-unavailable/'], unavailableRead), error => error === unavailable,
      '503 integrity or deadline failures must abort the baseline, never compare as equivalent content')
    const admin = { ...(await payload.find({ collection: 'users', overrideAccess: true, depth: 0, where: { role: { equals: 'administrator' } }, limit: 1 })).docs[0], collection: 'users' as const }
    assert.notEqual(state.migrationActors.member, state.migrationActors.admin)
    assert.ok((await planLegacyMigration(payload, a)).issues.some(issue => issue.includes('Explicit migration actorId')))
    await assert.rejects(applyLegacyMigration(payload, a), /Explicit migration actorId/)
    assert.ok((await planLegacyMigration(payload, a, { actorId: state.migrationActors.reviewer })).issues.some(issue => issue.includes('not currently authorized')))
    await assert.rejects(applyLegacyMigration(payload, a, { actorId: state.migrationActors.reviewer }), /not currently authorized/)
    assert.equal((await payload.db.pool.query('SELECT count(*)::int AS n FROM legacy_site_freeze')).rows[0].n, 0,
      'missing or incapable selected actor never freezes a site')
    // No explicit legacy row still requires one independent review and no direct
    // publication. A broader page policy must not silently replace that default.
    await payload.create({ collection: 'editorial-policies', user: admin, overrideAccess: false,
      data: { siteKey: b, model: 'pages', revision: 1, reviewers: 1, allowDirect: true, directProfiles: ['tour'] } })
    assert.ok((await planLegacyMigration(payload, b, selectedActor(state, b))).issues.some(issue => issue.includes('tours -> pages/tour')))
    await assert.rejects(applyLegacyMigration(payload, b, selectedActor(state, b)), /governance differs/)
    assert.equal((await payload.db.pool.query('SELECT count(*)::int AS n FROM legacy_site_freeze f JOIN sites s ON s.id=f.site_id WHERE s.site_id=$1', [b])).rows[0].n, 0)
    await payload.create({ collection: 'editorial-policies', user: admin, overrideAccess: false,
      data: { siteKey: b, model: 'pages', revision: 2, reviewers: 1 } })
    const policy = (model: 'tours' | 'pages', revision: number, reviewers: number) => payload.create({ collection: 'editorial-policies', user: admin, overrideAccess: false,
      data: { siteKey: a, model, revision, reviewers } })
    await policy('tours', 1, 2)
    await policy('pages', 1, 1)
    assert.ok((await planLegacyMigration(payload, a, selectedActor(state, a))).issues.some(issue => issue.includes('governance differs')))
    await assert.rejects(applyLegacyMigration(payload, a, selectedActor(state, a)), /governance differs/)
    assert.equal((await payload.db.pool.query('SELECT count(*)::int AS n FROM legacy_site_freeze f JOIN sites s ON s.id=f.site_id WHERE s.site_id=$1', [a])).rows[0].n, 0, 'policy preflight refuses before freezing')
    // Explicit administrator decision restores matching scope, recorded as a
    // new policy revision; historical policies and approvals remain untouched.
    await policy('tours', 2, 1)
    const plan = await planLegacyMigration(payload, a, selectedActor(state, a))
    assert.deepEqual(plan.issues, [])
    assert.deepEqual(plan.documents, { tours: 2, destinations: 2, experiences: 4, articles: 1 })
    assert.equal(plan.published, 5)
    const claimsOf = async (siteId: string) => (await payload.db.pool.query(`SELECT c.pathname, c.collection, c.document_id, c.state FROM route_claims c JOIN sites s ON s.id = c.site_id
      WHERE s.site_id = $1 ORDER BY c.pathname`, [siteId])).rows
    const before = await claimsOf(a)
    // Interruption in the middle of the copy: the whole site transaction rolls back.
    let copied = 0
    await assert.rejects(applyLegacyMigration(payload, a, { ...selectedActor(state, a), onDocument: () => { if (++copied === 3) throw new Error('simulated interruption') } }), /simulated interruption/)
    assert.deepEqual(await claimsOf(a), before, 'routes untouched after the interruption')
    assert.equal((await payload.db.pool.query('SELECT count(*)::int AS n FROM legacy_content_map m JOIN sites s ON s.id = m.site_id WHERE s.site_id = $1', [a])).rows[0].n, 0)
    assert.equal((await payload.db.pool.query("SELECT count(*)::int AS n FROM legacy_migration_runs r JOIN sites s ON s.id = r.site_id WHERE s.site_id = $1 AND phase = 'failed'", [a])).rows[0].n, 1)
    assert.equal((await payload.db.pool.query('SELECT count(*)::int AS n FROM legacy_site_freeze f JOIN sites s ON s.id = f.site_id WHERE s.site_id = $1', [a])).rows[0].n, 1, 'the site stays frozen until a successful run')
    const originalRun = (await payload.db.pool.query('SELECT run_id FROM legacy_site_freeze f JOIN sites s ON s.id=f.site_id WHERE s.site_id=$1', [a])).rows[0].run_id
    const failedRun = (await payload.db.pool.query('SELECT * FROM legacy_migration_runs WHERE id=$1', [originalRun])).rows[0]
    assert.equal(failedRun.report.actorId, state.migrationActors.member, 'explicit operator persists even on interruption')
    await assert.rejects(applyLegacyMigration(payload, a, { actorId: state.migrationActors.admin }), /originally recorded explicit actor/)
    assert.deepEqual((await payload.db.pool.query('SELECT * FROM legacy_migration_runs WHERE id=$1', [originalRun])).rows[0], failedRun,
      'another eligible operator cannot silently replace the recorded actor')
    await assert.rejects(applyLegacyMigration(payload, a, { ...selectedActor(state, a), beforeReconcile: async () => {
      assert.deepEqual(await claimsOf(a), before, 'other connections cannot see tentative route cutover')
      throw new Error('simulated interruption after copy before verification')
    } }), /simulated interruption after copy/)
    assert.deepEqual(await claimsOf(a), before, 'post-copy interruption leaves original route owners')
    // Recovery: the same command again.
    const report = await applyLegacyMigration(payload, a, selectedActor(state, a))
    assert.equal(report.runId, originalRun, 'resume retains the original durable baseline and run identity')
    assert.equal(report.actorId, state.migrationActors.member)
    assert.equal(report.phase, 'verified', JSON.stringify(report.reconciliation))
    assert.deepEqual([report.copied, report.transferred, report.skipped], [9, 5, 0])
    assert.equal(report.reconciliation?.v1.routes, 6, 'five former documents and one native page')
    assert.equal(report.reconciliation?.v1.identical, 6)
    const after = await claimsOf(a)
    assert.deepEqual(after.find(row => row.pathname === '/tours/inca/'), { ...before.find(row => row.pathname === '/tours/inca/'), state: 'previous' }, 'historical reservation stays with the former owner')
    assert.equal(after.find(row => row.pathname === '/tours/camino-inca/').collection, 'pages')
    assert.equal(after.find(row => row.pathname === '/tours/salkantay/').collection, 'pages', 'reservation of the draft-only tour follows its page')
    assert.equal(after.find(row => row.pathname === '/nosotros/').collection, 'pages')
    const evidence = await evidenceRows()
    for (const row of state.revisions) assert.ok(evidence.some(item => JSON.stringify(item) === JSON.stringify(row)), `evidence kept: ${row.collection} ${row.document_id}`)
    const transfers = (await payload.db.pool.query(`SELECT e.transferred_from_collection, e.old_pathname = e.pathname AS same FROM route_events e JOIN sites s ON s.id = e.site_id
      WHERE s.site_id = $1 AND e.transferred_from_collection IS NOT NULL`, [a])).rows
    assert.equal(transfers.length, 5)
    assert.ok(transfers.every(row => row.same))
    assert.deepEqual((await payload.db.pool.query(`SELECT DISTINCT e.actor_id FROM route_events e
      JOIN sites s ON s.id=e.site_id WHERE s.site_id=$1 AND e.transfer_run=$2`, [a, report.runId])).rows,
    [{ actor_id: state.migrationActors.member }], 'transfer evidence names the selected operator, not the first eligible administrator')
    const map = (await payload.db.pool.query(`SELECT m.legacy_collection, m.legacy_id, m.page_id, m.state, m.legacy_state, m.page_draft_version FROM legacy_content_map m JOIN sites s ON s.id = m.site_id
      WHERE s.site_id = $1 ORDER BY 1, 2`, [a])).rows
    assert.equal(map.length, 9)
    assert.equal(map.filter(row => row.state === 'copied').length, 4, 'unpublished states are copied with retained provenance')
    assert.equal(map.filter(row => row.page_draft_version).length, 5, 'transformed working revisions retain their own original evidence')
    const decisions = (await payload.db.pool.query(`SELECT provenance FROM legacy_content_map m JOIN sites s ON s.id=m.site_id WHERE s.site_id=$1`, [a])).rows
    for (const sourceState of ['in-review', 'approved', 'rejected']) {
      const decision = decisions.find(row => row.provenance.sourceState === sourceState)?.provenance
      assert.ok(decision?.sourceEvents.length)
      assert.equal(decision.decision, 'new-working-revision-required')
      assert.match(decision.reason, /fingerprint changed/)
    }
    assert.equal((await payload.db.pool.query(`SELECT count(*)::int AS n FROM route_events e JOIN sites s ON s.id=e.site_id
      WHERE s.site_id=$1 AND publication_mode='transfer' AND reviewer_id IS NULL AND transfer_source_event IS NOT NULL AND transfer_run IS NOT NULL`, [a])).rows[0].n, 5)
    // Idempotent: nothing is copied twice.
    const verifiedRun = (await payload.db.pool.query('SELECT * FROM legacy_migration_runs WHERE id=$1', [report.runId])).rows[0]
    const again = await applyLegacyMigration(payload, a, selectedActor(state, a))
    assert.deepEqual([again.phase, again.copied, again.skipped], ['verified', 0, 9])
    assert.equal(again.alreadyVerified, true)
    assert.equal(again.reconciliation, undefined, 'a no-op does not certify a new reconciliation')
    assert.deepEqual((await payload.db.pool.query('SELECT * FROM legacy_migration_runs WHERE id=$1', [report.runId])).rows[0], verifiedRun)
    assert.equal((await reconcile(payload, a)).ok, true)
    const reportB = await applyLegacyMigration(payload, b, selectedActor(state, b))
    assert.equal(reportB.phase, 'verified', JSON.stringify(reportB.reconciliation))
    assert.equal(reportB.actorId, state.migrationActors.admin, 'global administrator needs no site membership to be explicitly selected')
    state.pageIds = { [b]: (await payload.db.pool.query('SELECT page_id FROM legacy_content_map m JOIN sites s ON s.id = m.site_id WHERE s.site_id = $1 ORDER BY page_id', [b])).rows.map(row => row.page_id) }
    state.tourA = map.find(row => row.legacy_collection === 'tours' && row.state === 'transferred')!.page_id
    save(state)
    console.log('legacy apply: interrupted run left nothing; apply verified (6/6 published v1 routes, listings and settings identical); re-apply idempotent')
  }

  if (phase === 'runtime') {
    const state = load()
    const { a } = state.sites
    for (const siteId of Object.values(state.sites)) for (const pathname of state.routes[siteId]) {
      assert.deepEqual(await v1Of(siteId, pathname), state.v1[siteId + pathname], `v1 ${siteId}${pathname} identical after the migration`)
    }
    const { editor, call, step, publish } = await caller(state.realm)
    const legacy = (await payload.db.pool.query(`SELECT r.document_id, r.version_id, s.id AS site FROM editorial_resources r JOIN sites s ON s.id = r.site_id
      WHERE s.site_id = $1 AND r.collection = 'tours' ORDER BY r.document_id::int LIMIT 1`, [a])).rows[0]
    assert.equal(await status(call(editor, 'tours', step('edit', { id: legacy.document_id, version: legacy.version_id }, { title: 'Cambio' }))), 409, 'former collections are read-only (application)')
    assert.equal(await status(call(editor, 'tours', { action: 'create', siteId: a, content: { title: 'Nuevo', summary: 's', body: rich('b'), pathname: '/tours/nuevo/', seo: seo('Nuevo') } })), 409)
    // PostgreSQL refuses it too: the read-only guard runs before the attestation check.
    const refused = await payload.db.pool.query(`INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash)
      VALUES ('tours', $1, 'forged', $2, $3, repeat('a', 64))`, [legacy.document_id, editor.id, legacy.site]).then(() => null, error => error as Error)
    assert.match(String(refused?.message), /read-only after its migration/)
    // The migrated tour is edited from Páginas with its specialised data and republished.
    const resource = (await payload.db.pool.query("SELECT version_id, state FROM editorial_resources WHERE collection = 'pages' AND document_id = $1", [state.tourA])).rows[0]
    assert.equal(resource.state, 'draft', 'the newer legacy draft became the current page draft')
    const page = (await payload.findVersions({ collection: 'pages', where: { id: { equals: resource.version_id } }, overrideAccess: true, depth: 0, limit: 1 })).docs[0].version
    assert.equal(page.pageKind, 'tour')
    assert.equal(page.title, 'Camino Inca (borrador)')
    const edited = await call(editor, 'pages', step('edit', { id: state.tourA!, version: resource.version_id }, { profileData: { ...(page.profileData as object), durationDays: 6 } }))
    await publish('pages', edited)
    const v1 = await readPublicContent(payload, a, '/tours/camino-inca/') as unknown as { collection: string; title: string; details: { durationDays: number } }
    assert.deepEqual([v1.collection, v1.title, v1.details.durationDays], ['tours', 'Camino Inca (borrador)', 6], 'v1 compatibility follows the republished page')
    assert.equal((await readPublicPageV2(payload, a, '/tours/camino-inca/') as { pathname: string }).pathname, '/tours/camino-inca/')
    console.log('legacy runtime: v1 identical, former collections read-only (application and PostgreSQL), migrated tour edited from Páginas')
  }

  if (phase === 'rollback') {
    const state = load()
    const { a, b } = state.sites
    const original = (await payload.db.pool.query(`SELECT r.* FROM legacy_migration_runs r
      JOIN legacy_site_freeze f ON f.run_id=r.id JOIN sites s ON s.id=f.site_id WHERE s.site_id=$1`, [a])).rows[0]
    assert.equal(original.phase, 'verified')
    await assert.rejects(applyLegacyMigration(payload, a, { actorId: state.migrationActors.admin }), /originally recorded explicit actor/)
    const administrator = { ...await payload.findByID({ collection: 'users', id: state.migrationActors.admin, overrideAccess: true, depth: 0 }), collection: 'users' as const }
    const site = (await payload.db.pool.query('SELECT id FROM sites WHERE site_id=$1', [a])).rows[0].id
    const { docs: memberships } = await payload.find({ collection: 'site-memberships', overrideAccess: true, depth: 0,
      where: { and: [{ user: { equals: state.migrationActors.member } }, { site: { equals: site } }] } })
    assert.equal(memberships.length, 1)
    await payload.delete({ collection: 'site-memberships', id: memberships[0].id, user: administrator, overrideAccess: false })
    try {
      await assert.rejects(applyLegacyMigration(payload, a, selectedActor(state, a)), /not currently authorized/)
      assert.deepEqual((await payload.db.pool.query('SELECT * FROM legacy_migration_runs WHERE id=$1', [original.id])).rows[0], original,
        'revoked actor and actor replacement both leave the verified run intact')
    } finally {
      await payload.create({ collection: 'site-memberships', user: administrator, overrideAccess: false,
        data: { user: state.migrationActors.member, site, role: 'editor' } })
    }
    const noOp = await applyLegacyMigration(payload, a, selectedActor(state, a))
    assert.equal(noOp.alreadyVerified, true)
    assert.deepEqual([noOp.runId, noOp.copied, noOp.transferred, noOp.skipped], [original.id, 0, 0, 9])
    assert.equal(noOp.reconciliation, undefined)
    assert.equal((await reconcile(payload, a)).ok, false, 'historical equivalence correctly reports the legitimate newer publication separately')
    assert.deepEqual((await payload.db.pool.query('SELECT * FROM legacy_migration_runs WHERE id=$1', [original.id])).rows[0], original,
      'post-publication apply and read-only verify preserve original report, baseline, phase and finished_at')
    await assert.rejects(rollbackLegacyMigration(payload, a, { actorId: state.migrationActors.member }), /advanced editorially after migration|republished after the migration/)
    const rolled = await rollbackLegacyMigration(payload, b, { actorId: state.migrationActors.member })
    assert.deepEqual([rolled.phase, rolled.transferred, rolled.copied], ['rolled-back', 5, 9])
    assert.equal(rolled.actorId, state.migrationActors.member)
    assert.deepEqual((await payload.db.pool.query('SELECT DISTINCT actor_id FROM route_events WHERE transfer_run=$1', [rolled.runId])).rows,
      [{ actor_id: state.migrationActors.member }], 'inverse transfer names the explicitly selected rollback operator')
    const claims = (await payload.db.pool.query(`SELECT c.collection FROM route_claims c JOIN sites s ON s.id = c.site_id WHERE s.site_id = $1 AND c.state = 'published' AND c.pathname <> '/nosotros/'`, [b])).rows
    assert.ok(claims.every(row => row.collection !== 'pages'), 'routes back with their former owners')
    for (const pathname of state.routes[b]) assert.deepEqual(await v1Of(b, pathname), state.v1[b + pathname], `v1 ${b}${pathname} identical after rollback`)
    // Retry after rollback: the same pages are reused.
    const reapplied = await applyLegacyMigration(payload, b, selectedActor(state, b))
    assert.equal(reapplied.phase, 'verified', JSON.stringify(reapplied.reconciliation))
    assert.deepEqual((await payload.db.pool.query('SELECT page_id FROM legacy_content_map m JOIN sites s ON s.id = m.site_id WHERE s.site_id = $1 ORDER BY page_id', [b])).rows.map(row => row.page_id), state.pageIds![b])
    console.log('legacy rollback: refused for a republished page, restored and re-applied for an untouched site')
  }

  if (phase === 'final') {
    const state = load()
    for (const pathname of state.routes[state.sites.b]) assert.deepEqual(await v1Of(state.sites.b, pathname), state.v1[state.sites.b + pathname], `v1 ${pathname} identical after rollback and re-apply`)
    console.log('legacy final: v1 identical after rollback and re-apply')
  }
  if (phase === 'copied-publish') {
    const state = load()
    const { editor, publish } = await caller(state.realm)
    const row = (await payload.db.pool.query(`SELECT m.page_id, r.version_id FROM legacy_content_map m
      JOIN sites s ON s.id=m.site_id JOIN editorial_resources r ON r.collection='pages' AND r.document_id=m.page_id
      WHERE s.site_id=$1 AND m.state='copied' AND m.legacy_collection='tours' LIMIT 1`, [state.sites.b])).rows[0]
    assert.ok(row)
    await publish('pages', { id: row.page_id, version: row.version_id })
    assert.ok(editor.id)
    assert.equal((await readPublicPageV2(payload, state.sites.b, '/tours/salkantay/')).profile?.data.durationDays, 5)
  }
  if (phase === 'copied-rollback') {
    const state = load()
    const before = (await payload.db.pool.query(`SELECT c.* FROM route_claims c JOIN sites s ON s.id=c.site_id WHERE s.site_id=$1 ORDER BY pathname`, [state.sites.b])).rows
    await assert.rejects(rollbackLegacyMigration(payload, state.sites.b, { actorId: state.migrationActors.member }), /advanced editorially after migration/)
    assert.deepEqual((await payload.db.pool.query(`SELECT c.* FROM route_claims c JOIN sites s ON s.id=c.site_id WHERE s.site_id=$1 ORDER BY pathname`, [state.sites.b])).rows, before)
    assert.equal((await readPublicPageV2(payload, state.sites.b, '/tours/salkantay/')).profile?.data.durationDays, 5, 'refused rollback preserves newly published copied page')
  }
} finally {
  await payload.destroy()
}
