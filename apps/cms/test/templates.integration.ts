/** TER-46/47 · Linked global templates through the real workflows, the public
 * v2 read and PostgreSQL, with the CMS running as illapa_app. Synthetic data on
 * a disposable database seeded by test/unified-e2e-setup.ts (sites illapa-en,
 * illapa-es, illapa-pt; accounts e2e-*). Re-runnable: every name is stamped.
 *
 * Covers: global authority (deny by default, members refused, separation of
 * duties, revocation), drafts that never reach public pages, approved and direct
 * publication with the reviewed impact, propagation in read without touching any
 * page revision, slot data per page and per site, retire/restore, incompatible
 * type changes, hidden instances absent from the public contract and from v1,
 * local extensions, promotion (idempotent, no duplication, hidden elsewhere),
 * free page → template reused by another site without copying data, the cache
 * and the raw PostgreSQL protections of the new tables for the runtime role.
 *
 * Review round 1: one identity per instance through derive → link → promote
 * (A1), identity bound to its type and impact = read (A2), hidden components
 * with a withdrawn image (A3), promotions only with an independent approval
 * (A4), SQL equivalence with valid attestations (A5), template switch keeping
 * former data (M1), retired promotion resumed (M4) and lookup by ID (M5). */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { APIError, createLocalReq, getPayload, type CollectionSlug, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { templateCommand } from '../src/editorial/composition/templates'
import { pageUsage } from '../src/editorial/composition/store'
import { fingerprint } from '../src/editorial/fingerprint'
import { templateCatalog, templateWorkspace } from '../src/editorial/composition/endpoints'
import { templateAttestationValue, type TemplateAttestationKind, type TemplateAttestedRow } from '../src/editorial/composition/attestation'
import { attestationKey, attestationValue } from '../src/operations/attestation'
import { transitionMedia, uploadMedia } from '../src/media/commands'
import { readPublicPageV2 } from '../src/public/v2'
import { PublicReadError, readPublicContent } from '../src/public/v1'
import { templateCacheSize } from '../src/public/read-cache'
import { isPublicPageV2 } from '../../../packages/contracts/public-page-v2'

const database = new URL(process.env.DATABASE_URL || '')
assert.equal(decodeURIComponent(database.username), 'illapa_app', 'runs as the runtime role')
assert.match(database.pathname, /^\/illapa_disposable_[a-f0-9]{32}$/, 'disposable database required')
const payload = await getPayload({ config })
const stamp = Date.now().toString(36)
const password = 'ter46-integration-disposable-password'
const status = async (work: Promise<unknown>) => { try { await work; return 200 } catch (error) { return error instanceof APIError || error instanceof PublicReadError ? error.status : 500 } }
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
type Doc = { id: string; version: string }
type T = { id: string; revision: number; state: string; version?: number; slotId?: string; idempotent?: boolean; resumed?: boolean }

try {
  const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
  const account = async (name: string) => ({ ...(await payload.find({ collection: 'users', where: { email: { equals: `${prefix}-${name}@example.test` } }, overrideAccess: true, depth: 0, limit: 1 })).docs[0], collection: 'users' as const }) as TypedUser
  const admin = await account('admin'), editor = await account('editor'), reviewer = await account('reviewer'), publisher = await account('publisher')
  assert.ok(admin.id && editor.id, 'seeded accounts required')
  const person = async (name: string, role: 'member' | 'administrator') => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false,
    data: { email: `ter46-${name}-${stamp}@example.test`, password, role } }), collection: 'users' as const }) as TypedUser
  const second = await person('second-admin', 'administrator')
  const fields = (slug: string) => payload.collections[slug as CollectionSlug].config.custom?.illapaEditorial?.contentFields
  const page = async (user: TypedUser, input: object) => editorialCommand(await createLocalReq({ user }, payload), 'pages', fields('pages'), input) as Promise<Doc & { state: string }>
  const step = (action: string, doc: Doc, content?: object) => ({ action, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
  const publishPage = async (doc: Doc) => { await page(editor, step('submit', doc)); await page(reviewer, step('approve', doc)); return page(publisher, step('publish', doc)) }
  const template = async (user: TypedUser, input: object) => templateCommand(await createLocalReq({ user }, payload), input) as Promise<T>
  const tstep = (action: string, doc: T, extra: object = {}) => ({ action, id: doc.id, expectedRevision: doc.revision, ...extra })
  type Selected = { revision: number; impact: { hash: string; pages: unknown[]; sites: { siteId: string }[]; removed: { slotId: string; pages: unknown[] }[]; adopted: unknown[]; incompatible: unknown[] }
    impactError: string | null; pending: { slotId: string; preparedBy: number }[]; structure: { slots: { slotId: string; type: string; label: string; source?: { page: string; instance: string } }[] }; restorable: { slotId: string }[] }
  const workspace = async (id: string, user: TypedUser = admin) => {
    const req = await createLocalReq({ user }, payload)
    Object.assign(req, { url: `http://localhost/api/templates/workspace?id=${id}` })
    const response = await templateWorkspace(req)
    return { status: response.status, body: await response.json() as { selected: Selected } }
  }
  /** Current working version of a page (expected version of the next command). */
  const pointer = async (id: string): Promise<Doc> => ({ id, version: (await payload.db.pool.query(`SELECT version_id FROM editorial_resources WHERE collection = 'pages' AND document_id = $1`, [id])).rows[0].version_id })
  const draftRows = async (id: string) => (await payload.findByID({ collection: 'pages', id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { sections: Record<string, unknown>[] }).sections
  const impactHash = async (id: string) => (await workspace(id)).body.selected.impact.hash
  const publishTemplate = async (doc: T, user: TypedUser, direct = false) => template(user, tstep('publish', doc, { impactHash: await impactHash(doc.id), ...(direct ? { direct: true } : {}) }))
  const read = async (siteId: string, pathname: string) => {
    const result = await readPublicPageV2(payload, siteId, pathname)
    assert.ok(isPublicPageV2(result))
    return result as typeof result & { composition: { page: { id: string; version: string }; template: { id: string; version: number; mode: string } | null } }
  }
  const types = (result: Awaited<ReturnType<typeof read>>) => result.components.slice(1).map(component => component.type)
  const seo = (title: string) => ({ title, description: 'Descripción sintética de ' + title, indexIntent: 'noindex' })

  // --- Authority: deny by default; a site role never grants template authority.
  const structure = { title: `Ficha de destino ${stamp}`, mode: 'flexible', slots: [
    { type: 'rich-text', label: 'Introducción' }, { type: 'faq', label: 'Preguntas frecuentes' }, { type: 'itinerary', label: 'Itinerario' }] }
  assert.equal(await status(template(editor, { action: 'create', content: structure })), 403, 'editor with memberships on every site')
  assert.equal(await status(template(publisher, { action: 'create', content: structure })), 403)
  assert.equal(await status(templateCommand(await createLocalReq({}, payload), { action: 'create', content: structure })), 403, 'anonymous')
  assert.equal(await status(template(admin, { action: 'create', content: { ...structure, slots: [{ type: 'prose', label: 'v1' }] } })), 400, 'legacy block is not a slot type')
  assert.equal(await status(template(admin, { action: 'create', content: { ...structure, extra: 1 } })), 400, 'closed content')
  assert.equal(await status(template(admin, { action: 'create', content: structure, siteId: 'illapa-es' })), 400, 'closed command')
  // Native writes are refused even to an administrator (REST and Local API share these access rules).
  assert.equal(await status(payload.create({ collection: 'templates', user: admin, overrideAccess: false, data: { title: 'x', mode: 'fixed' } })), 403)

  let t1 = await template(admin, { action: 'create', content: structure })
  assert.equal(t1.state, 'draft'); assert.equal(t1.revision, 1)
  assert.equal(await status(payload.update({ collection: 'templates', id: t1.id, user: admin, overrideAccess: false, data: { title: 'x' } })), 403)
  assert.equal(await status(payload.delete({ collection: 'templates', id: t1.id, user: admin, overrideAccess: false })), 403)
  assert.equal((await workspace(t1.id, editor)).status, 403, 'impact and history are global')
  const draft = (await workspace(t1.id)).body.selected.structure.slots
  const [intro, faq, itinerary] = draft.map(slot => slot.slotId)
  assert.equal(new Set([intro, faq, itinerary]).size, 3)

  // A page can only link a published template.
  const content = (locale: string, faqs: number, stages: number, extra: object[] = []) => ({
    title: `Destino ${locale} ${stamp}`, summary: `Resumen ${locale}`, body: rich(`Cuerpo ${locale}`), seo: seo(`Destino ${locale}`), pageKind: 'generic', slug: `destino-${stamp}`,
    template: Number(t1.id), sections: [
      { blockType: 'faq', slot: faq, items: Array.from({ length: faqs }, (_, at) => ({ question: `Pregunta ${at + 1} ${locale}?`, answer: `Respuesta ${at + 1} ${locale}` })) },
      { blockType: 'itinerary', slot: itinerary, stages: Array.from({ length: stages }, (_, at) => ({ day: at + 1, title: `Día ${at + 1} ${locale}`, description: `Etapa ${locale}` })) },
      { blockType: 'rich-text', slot: intro, body: rich(`Introducción ${locale}`) }, ...extra] })
  assert.equal(await status(page(editor, { action: 'create', siteId: 'illapa-es', content: content('es', 1, 1) })), 400, 'unpublished template')

  // Review: the author never approves their own revision; then approved publication.
  t1 = await template(admin, tstep('submit', t1))
  assert.equal(await status(template(admin, tstep('approve', t1))), 403, 'self-approval')
  t1 = await template(second, tstep('approve', t1))
  assert.equal(t1.state, 'approved')
  assert.equal(await status(template(admin, tstep('publish', t1, { impactHash: '0'.repeat(64) }))), 409, 'impact not reviewed')
  assert.equal(await status(template(editor, tstep('publish', t1, { impactHash: await impactHash(t1.id) }))), 403)
  t1 = await publishTemplate(t1, admin)
  assert.deepEqual([t1.state, t1.version], ['published', 1])
  const evidence = (await payload.db.pool.query('SELECT mode, publisher_id, approver_id FROM template_publications WHERE template_id = $1', [t1.id])).rows
  assert.deepEqual(evidence, [{ mode: 'approved', publisher_id: admin.id, approver_id: second.id }], 'truthful evidence of actor, mode and version')

  // --- Pages of three sites linked to the template: same schema and renderer, own data.
  const pathname = `/destino-${stamp}/`
  const pages: Record<string, Doc> = {}
  const locals: Record<string, string> = {}
  for (const [siteId, locale, faqs, stages] of [['illapa-en', 'en', 1, 2], ['illapa-es', 'es', 3, 1], ['illapa-pt', 'pt', 2, 3]] as const) {
    const extra = siteId === 'illapa-es' ? [{ blockType: 'list', style: 'bullet', placement: 'after', anchor: intro, items: [{ text: 'Consejo local es' }] }] : []
    const created = await page(editor, { action: 'create', siteId, content: content(locale, faqs, stages, extra) })
    const saved = await payload.findByID({ collection: 'pages', id: created.id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { sections: { instanceId: string; blockType: string }[] }
    assert.ok(saved.sections.every(row => /^[0-9a-f-]{36}$/.test(row.instanceId)), 'the server assigns stable instance identities')
    if (siteId === 'illapa-es') locals.es = saved.sections.find(row => row.blockType === 'list')!.instanceId
    pages[siteId] = await publishPage(created)
  }
  const before: Record<string, Awaited<ReturnType<typeof read>>> = {}
  for (const siteId of Object.keys(pages)) {
    before[siteId] = await read(siteId, pathname)
    assert.deepEqual(before[siteId].composition.template, { id: t1.id, version: 1, mode: 'flexible' })
    assert.equal(before[siteId].composition.page.id, pages[siteId].id)
  }
  assert.deepEqual(types(before['illapa-en']), ['rich-text', 'faq', 'itinerary'])
  assert.deepEqual(types(before['illapa-es']), ['rich-text', 'list', 'faq', 'itinerary'], 'local extension after its anchor')
  const faqOf = (result: Awaited<ReturnType<typeof read>>) => result.components.find(component => component.type === 'faq') as { items: unknown[]; instance: { id: string; origin: string; slotId: string } }
  assert.deepEqual([1, 3, 2], ['illapa-en', 'illapa-es', 'illapa-pt'].map(siteId => faqOf(before[siteId]).items.length), 'per-page data, never copied between sites')
  assert.deepEqual(faqOf(before['illapa-es']).instance, { id: faqOf(before['illapa-es']).instance.id, origin: 'template', schemaVersion: 1, slotId: faq })
  const revisionHashes = async () => (await payload.db.pool.query(`SELECT document_id, version_id, content_hash FROM editorial_revisions WHERE collection = 'pages'
    AND document_id = ANY($1::text[]) ORDER BY document_id, version_id`, [Object.values(pages).map(doc => doc.id)])).rows
  const hashesBefore = await revisionHashes()

  // --- A draft of the template changes nothing public.
  t1 = await template(admin, tstep('edit', t1, { content: { title: structure.title, mode: 'flexible', slots: [
    { slotId: itinerary, label: 'Itinerario' }, { slotId: intro, label: 'Introducción' }, { slotId: faq, label: 'Preguntas frecuentes' }] } }))
  for (const siteId of Object.keys(pages)) assert.deepEqual(await read(siteId, pathname), before[siteId], 'template drafts never reach public pages')
  // Type of a slot identity is immutable; an unknown identity is refused.
  assert.equal(await status(template(admin, tstep('edit', t1, { content: { title: 'x', mode: 'flexible', slots: [{ slotId: faq, type: 'list', label: 'x' }] } }))), 409)
  assert.equal(await status(template(admin, tstep('edit', t1, { content: { title: 'x', mode: 'flexible', slots: [{ slotId: '00000000-0000-4000-8000-000000000000', label: 'x' }] } }))), 400)
  // Optimistic concurrency.
  assert.equal(await status(template(admin, { ...tstep('edit', t1), expectedRevision: t1.revision - 1, content: structure })), 409)

  // Direct publication (no review) by a global administrator, recorded as such.
  const impact = (await workspace(t1.id)).body.selected.impact
  assert.equal(impact.pages.length, 3 * 2, 'draft and published revision of each linked page')
  assert.deepEqual(impact.sites.map(site => site.siteId), ['illapa-en', 'illapa-es', 'illapa-pt'])
  const cacheBefore = templateCacheSize()
  t1 = await publishTemplate(t1, second, true)
  assert.equal(t1.version, 2)
  assert.deepEqual((await payload.db.pool.query('SELECT mode, approver_id FROM template_publications WHERE template_id = $1 AND version = 2', [t1.id])).rows, [{ mode: 'direct', approver_id: null }])
  for (const siteId of Object.keys(pages)) {
    const now = await read(siteId, pathname)
    assert.equal(now.composition.template?.version, 2, 'the latest publication decides')
    assert.equal(now.composition.page.version, before[siteId].composition.page.version, 'the page revision is the same approved one')
    assert.equal(types(now)[0], 'itinerary')
    assert.deepEqual(faqOf(now).items, faqOf(before[siteId]).items, 'page data unchanged')
  }
  assert.deepEqual(types(await read('illapa-es', pathname)), ['itinerary', 'rich-text', 'list', 'faq'], 'the local follows its anchor')
  assert.deepEqual(await revisionHashes(), hashesBefore, 'no approved page revision was rewritten')
  assert.ok(templateCacheSize() <= cacheBefore + 1)

  // --- Hidden instances (inherited and local): kept, never public, not in v1.
  const esNow = (await payload.db.pool.query(`SELECT version_id FROM editorial_resources WHERE collection = 'pages' AND document_id = $1`, [pages['illapa-es'].id])).rows[0]
  const esDraft = await payload.findByID({ collection: 'pages', id: pages['illapa-es'].id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { sections: Record<string, unknown>[] }
  const hide = (rows: Record<string, unknown>[], match: (row: Record<string, unknown>) => boolean, hidden: boolean) => rows.map(row => {
    const { id: _id, ...rest } = row; void _id
    return match(row) ? { ...rest, hidden } : rest
  })
  let es = await page(editor, step('edit', { id: pages['illapa-es'].id, version: esNow.version_id }, { sections: hide(esDraft.sections, row => row.slot === faq || row.blockType === 'list', true) }))
  es = await publishPage(es)
  const hidden = await read('illapa-es', pathname)
  assert.deepEqual(types(hidden), ['itinerary', 'rich-text'])
  assert.ok(!JSON.stringify(hidden).includes('Pregunta 1 es') && !JSON.stringify(hidden).includes('Consejo local es'), 'hidden data absent from the public contract')
  assert.equal(await status(readPublicContent(payload, 'illapa-es', pathname)), 404, 'v1 never serves hidden composition')
  const kept = await payload.findByID({ collection: 'pages', id: es.id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { sections: Record<string, unknown>[] }
  assert.equal((kept.sections.find(row => row.slot === faq)!.items as unknown[]).length, 3, 'hiding is not deleting')
  // Showing them again recovers the same data.
  const visible = await page(editor, step('edit', es, { sections: hide(kept.sections, () => true, false) }))
  es = await publishPage(visible)
  assert.equal(faqOf(await read('illapa-es', pathname)).items.length, 3)
  assert.deepEqual(types(await read('illapa-es', pathname)), ['itinerary', 'rich-text', 'list', 'faq'])

  // --- Retire a slot (data kept), then restore the published structure.
  const t1Slots = (await workspace(t1.id)).body.selected.structure.slots
  t1 = await template(admin, tstep('edit', t1, { content: { title: structure.title, mode: 'flexible', slots: t1Slots.filter(slot => slot.slotId !== itinerary).map(slot => ({ slotId: slot.slotId, label: slot.label })) } }))
  const retire = (await workspace(t1.id)).body.selected.impact
  assert.equal(retire.removed[0].slotId, itinerary)
  assert.equal(retire.removed[0].pages.length, 6, 'every page revision holding its data is reported before publishing')
  t1 = await publishTemplate(t1, admin, true)
  assert.ok(!types(await read('illapa-pt', pathname)).includes('itinerary'))
  t1 = await template(admin, tstep('restore', t1, { version: 2 }))
  t1 = await publishTemplate(t1, admin, true)
  const restored = await read('illapa-pt', pathname)
  assert.equal((restored.components.find(component => component.type === 'itinerary') as { stages: unknown[] }).stages.length, 3, 'restored slot recovers the page data')

  // --- Promotion of the ES local list to the template (TER-47): prepared in a
  // draft, then reviewed and approved by someone other than who prepared it.
  const promote = { siteId: 'illapa-es', pageId: es.id, instanceId: locals.es, placement: 'end', label: 'Consejos' }
  assert.equal(await status(template(editor, tstep('promote', t1, promote))), 403)
  const prepared = await template(admin, tstep('promote', t1, promote))
  assert.ok(prepared.slotId && prepared.revision === t1.revision + 1)
  const retry = await template(admin, tstep('promote', t1, promote))
  assert.deepEqual([retry.idempotent, retry.slotId, retry.revision], [true, prepared.slotId, prepared.revision], 'a retry answers the same promotion')
  for (const siteId of Object.keys(pages)) assert.ok(!(await read(siteId, pathname)).components.some(component => component.instance?.slotId === prepared.slotId), 'prepared, not published')
  const promotedSelected = (await workspace(t1.id)).body.selected
  assert.equal(promotedSelected.impact.adopted.length, 2, 'draft and published revision of the source page adopt their instance')
  assert.deepEqual(promotedSelected.pending.map(item => [item.slotId, item.preparedBy]), [[prepared.slotId, admin.id]])
  // A4: a revision that incorporates a pending promotion is never published directly.
  const pendingT1 = { ...t1, revision: prepared.revision, state: 'draft' }
  assert.equal(await status(publishTemplate(pendingT1, admin, true)), 409, 'no direct publication of a promotion')
  // Another administrator edits it: the author is no longer who prepared it.
  const promotionReviewer = await person('promotion-reviewer', 'administrator')
  let promoted = await template(second, tstep('edit', pendingT1, { content: { title: structure.title, mode: 'flexible',
    slots: promotedSelected.structure.slots.map(slot => ({ slotId: slot.slotId, label: slot.slotId === prepared.slotId ? 'Consejos locales' : slot.label })) } }))
  promoted = await template(second, tstep('submit', promoted))
  assert.equal(await status(template(admin, tstep('approve', promoted))), 403, 'whoever prepared the promotion cannot approve it')
  promoted = await template(promotionReviewer, tstep('approve', promoted))
  t1 = await publishTemplate(promoted, admin)
  assert.deepEqual((await payload.db.pool.query('SELECT mode, approver_id FROM template_publications WHERE template_id = $1 AND version = $2', [t1.id, t1.version])).rows,
    [{ mode: 'approved', approver_id: promotionReviewer.id }], 'independent approval recorded')
  assert.deepEqual((await workspace(t1.id)).body.selected.pending, [], 'published: no longer pending')
  const esPromoted = await read('illapa-es', pathname)
  const lists = esPromoted.components.filter(component => component.type === 'list')
  assert.equal(lists.length, 1, 'no duplication')
  assert.deepEqual(lists[0].instance, { id: locals.es, origin: 'template', schemaVersion: 1, slotId: prepared.slotId })
  assert.equal(esPromoted.components.at(-1)?.type, 'list', 'at the slot position')
  assert.ok(!(await read('illapa-en', pathname)).components.some(component => component.type === 'list'), 'other pages inherit it hidden and empty')
  // Another site activates the new slot with its own data.
  const enDraft = await draftRows(pages['illapa-en'].id)
  const en = await page(editor, step('edit', await pointer(pages['illapa-en'].id), { sections: [...hide(enDraft, () => false, false),
    { blockType: 'list', slot: prepared.slotId, style: 'number', items: [{ text: 'English tip' }] }] }))
  assert.equal((await publishPage(en)).state, 'published')
  const enList = (await read('illapa-en', pathname)).components.find(component => component.type === 'list') as { items: string[] }
  assert.deepEqual(enList.items, ['English tip'])
  // A1: an instance that already fills a slot of its page's template is not local.
  let other = await template(admin, { action: 'create', content: { title: `Otra ${stamp}`, mode: 'fixed', slots: [{ type: 'heading', label: 'Título' }] } })
  assert.equal(await status(template(admin, tstep('promote', other, promote))), 409, 'the ES list fills the promoted slot of its template')
  // Promoting a really local instance to a template its page is not linked to keeps it where it is.
  const spare = await publishPage(await page(editor, { action: 'create', siteId: 'illapa-pt', content: { title: `Suelta ${stamp}`, summary: 'Resumo', body: rich('Corpo'),
    seo: seo('Suelta'), pageKind: 'generic', slug: `suelta-${stamp}`, sections: [{ blockType: 'heading', level: '2', text: 'Título suelto' }] } }))
  const spareHeading = String((await draftRows(spare.id))[0].instanceId)
  other = await template(admin, tstep('promote', other, { siteId: 'illapa-pt', pageId: spare.id, instanceId: spareHeading, placement: 'end' }))
  other = await template(admin, tstep('submit', other)); other = await template(second, tstep('approve', other)); other = await publishTemplate(other, admin)
  assert.deepEqual((await read('illapa-pt', `/suelta-${stamp}/`)).components.slice(1).map(component => component.instance?.origin), ['local'])
  assert.equal((await read('illapa-es', pathname)).components.filter(component => component.type === 'list').length, 1)

  // --- Free page → global template → reused by another site without copying data.
  const free = await publishPage(await page(editor, { action: 'create', siteId: 'illapa-en', content: { title: `Libre ${stamp}`, summary: 'Resumen', body: rich('Cuerpo'),
    seo: seo('Libre'), pageKind: 'generic', slug: `libre-${stamp}`, sections: [{ blockType: 'heading', level: '2', text: 'Free heading EN' }, { blockType: 'faq', items: [{ question: 'Free EN?', answer: 'Yes' }] }] } }))
  assert.equal(await status(template(editor, { action: 'derive', siteId: 'illapa-en', pageId: free.id, title: 'x' })), 403)
  let derived = await template(admin, { action: 'derive', siteId: 'illapa-en', pageId: free.id, title: `Derivada ${stamp}`, mode: 'fixed' })
  const derivedRevision = (await payload.db.pool.query('SELECT structure FROM template_revisions WHERE template_id = $1', [derived.id])).rows[0].structure
  assert.ok(!JSON.stringify(derivedRevision).includes('Free'), 'the structure, never the data')
  assert.deepEqual(derivedRevision.slots.map((slot: { type: string }) => slot.type), ['heading', 'faq'])
  derived = await template(admin, tstep('submit', derived)); derived = await template(second, tstep('approve', derived)); derived = await publishTemplate(derived, admin)
  const [heading, faq2] = derivedRevision.slots.map((slot: { slotId: string }) => slot.slotId)
  const pt = await publishPage(await page(editor, { action: 'create', siteId: 'illapa-pt', content: { title: `Reuso ${stamp}`, summary: 'Resumo', body: rich('Corpo'),
    seo: seo('Reuso'), pageKind: 'generic', slug: `reuso-${stamp}`, template: Number(derived.id), sections: [
      { blockType: 'faq', slot: faq2, items: [{ question: 'Pergunta PT?', answer: 'Sim' }, { question: 'Outra?', answer: 'Não' }] },
      { blockType: 'heading', slot: heading, level: '3', text: 'Título PT' }] } }))
  const reused = await read('illapa-pt', `/reuso-${stamp}/`)
  assert.deepEqual(types(reused), ['heading', 'faq'])
  assert.ok(!JSON.stringify(reused).includes('Free'), 'no data copied from the source site')
  assert.equal(reused.composition.page.id, pt.id)
  assert.equal((await read('illapa-en', `/libre-${stamp}/`)).composition.template, null, 'the source page stays free')

  // --- A1: derive → link → promote through the official API. The source page,
  // linked to the derived template, shows its instances in the derived slots;
  // promoting one of them answers that slot (one identity per instance).
  const freeRows = await draftRows(free.id)
  const freeFaq = String(freeRows.find(row => row.blockType === 'faq')!.instanceId)
  const linkedFree = await publishPage(await page(editor, step('edit', await pointer(free.id), { template: Number(derived.id) })))
  const adoptedRead = await read('illapa-en', `/libre-${stamp}/`)
  assert.deepEqual(adoptedRead.components.slice(1).map(component => [component.type, component.instance?.origin, component.instance?.slotId]),
    [['heading', 'template', heading], ['faq', 'template', faq2]], 'adopted once each, no copy')
  assert.equal(adoptedRead.composition.page.version, linkedFree.version)
  const derivedSlots = async () => (await workspace(derived.id)).body.selected.structure.slots
  const again1 = await template(admin, tstep('promote', derived, { siteId: 'illapa-en', pageId: free.id, instanceId: freeFaq, placement: 'end' }))
  assert.deepEqual([again1.idempotent, again1.slotId, again1.revision], [true, faq2, derived.revision], 'the derived slot answers; no second slot')
  assert.equal((await derivedSlots()).length, 2)
  assert.equal(new Set((await derivedSlots()).filter(slot => slot.source).map(slot => slot.source!.instance)).size, 2, 'unique provenance')
  // M4: retired from the draft, a retry resumes the same identity in a new draft.
  const retiredDerived = await template(admin, tstep('edit', derived, { content: { title: `Derivada ${stamp}`, mode: 'fixed', slots: [{ slotId: heading, label: 'Encabezado' }] } }))
  const resumed = await template(admin, { action: 'promote', id: derived.id, expectedRevision: retiredDerived.revision, siteId: 'illapa-en', pageId: free.id, instanceId: freeFaq, placement: 'end' })
  assert.deepEqual([resumed.resumed, resumed.slotId, resumed.revision, resumed.state], [true, faq2, retiredDerived.revision + 1, 'draft'])
  assert.deepEqual((await derivedSlots()).map(slot => slot.slotId), [heading, faq2])
  const resumedAgain = await template(admin, { action: 'promote', id: derived.id, expectedRevision: 1, siteId: 'illapa-en', pageId: free.id, instanceId: freeFaq, placement: 'end' })
  assert.deepEqual([resumedAgain.idempotent, resumedAgain.slotId, resumedAgain.revision], [true, faq2, resumed.revision], 'a retry answers the effective state of the slot')
  assert.equal(Number((await payload.db.pool.query('SELECT count(*)::integer AS n FROM template_promotions WHERE template_id = $1', [derived.id])).rows[0].n), 0, 'a derived slot is not a promotion')

  // --- M1: switching to another template keeps the former data inactive (no 400) and back again.
  const switching = await publishPage(await page(editor, { action: 'create', siteId: 'illapa-es', content: { title: `Cambio ${stamp}`, summary: 'Resumen', body: rich('Cuerpo'),
    seo: seo('Cambio'), pageKind: 'generic', slug: `cambio-${stamp}`, template: Number(t1.id), sections: [{ blockType: 'faq', slot: faq, items: [{ question: 'Cambio?', answer: 'Sí' }] }] } }))
  const switched = await publishPage(await page(editor, step('edit', await pointer(switching.id), { template: Number(derived.id) })))
  const switchedRead = await read('illapa-es', `/cambio-${stamp}/`)
  assert.equal(switchedRead.composition.template?.id, derived.id)
  assert.ok(!JSON.stringify(switchedRead).includes('Cambio?'), 'the data of the former template is not published')
  assert.equal((await draftRows(switched.id)).find(row => row.slot === faq)?.items !== undefined, true, 'and it is kept')
  await publishPage(await page(editor, step('edit', await pointer(switching.id), { template: Number(t1.id) })))
  assert.ok(JSON.stringify(await read('illapa-es', `/cambio-${stamp}/`)).includes('Cambio?'), 'linking the former template again shows it')

  // --- A2: an instance identity keeps the type that received it, and never comes back.
  const identity = await page(editor, { action: 'create', siteId: 'illapa-es', content: { title: `Identidad ${stamp}`, slug: `identidad-${stamp}`, sections: [{ blockType: 'heading', level: '2', text: 'Uno' }] } })
  const identityId = String((await draftRows(identity.id))[0].instanceId)
  assert.equal(await status(page(editor, step('edit', identity, { sections: [{ blockType: 'list', instanceId: identityId, style: 'bullet', items: [] }] }))), 400, 'same identity, another type')
  assert.equal(await status(page(editor, step('edit', identity, { sections: [{ blockType: 'heading', instanceId: randomUUID(), level: '2', text: 'x' }] }))), 400, 'identity unknown to the page')
  assert.equal(await status(page(editor, { action: 'create', siteId: 'illapa-es', content: { title: `Identidad2 ${stamp}`, slug: `identidad2-${stamp}`,
    sections: [{ blockType: 'heading', instanceId: randomUUID(), level: '2', text: 'x' }] } })), 400, 'a new page receives identities from the server')
  const emptied = await page(editor, step('edit', identity, { sections: [] }))
  assert.equal(await status(page(editor, step('edit', emptied, { sections: [{ blockType: 'heading', instanceId: identityId, level: '2', text: 'Uno' }] }))), 400, 'an identity that left the page never comes back')

  // --- Page-side composition rules (save and review), on the real workflow.
  const unknown = '00000000-0000-4000-8000-000000000000'
  const draftPage = (sections: object[], template: number, siteId = 'illapa-es') => page(editor, { action: 'create', siteId, content: { title: `Regla ${stamp} ${Math.random().toString(36).slice(2, 7)}`,
    slug: `regla-${stamp}-${Math.random().toString(36).slice(2, 7)}`, summary: 'Resumen', body: rich('Cuerpo'), seo: seo('Regla'), pageKind: 'generic', template, sections } })
  assert.equal(await status(draftPage([{ blockType: 'faq', slot: unknown, items: [] }], Number(t1.id))), 400, 'unknown slot identity')
  assert.equal(await status(draftPage([{ blockType: 'list', slot: faq, style: 'bullet', items: [] }], Number(t1.id))), 400, 'slot type mismatch')
  assert.equal(await status(draftPage([{ blockType: 'faq', slot: faq, items: [] }, { blockType: 'faq', slot: faq, items: [] }], Number(t1.id))), 400, 'two instances claim one slot')
  assert.equal(await status(draftPage([{ blockType: 'heading', placement: 'after', level: '2', text: 'x' }], Number(t1.id))), 400, 'before/after needs an anchor')
  assert.equal(await status(draftPage([{ blockType: 'heading', slot: faq, placement: 'end', level: '2', text: 'x' }], Number(t1.id))), 400, 'a slot instance has no local position')
  const orphan = await draftPage([{ blockType: 'heading', placement: 'after', anchor: unknown, level: '2', text: 'Huérfano' }], Number(t1.id))
  assert.equal(await status(page(editor, step('submit', orphan))), 409, 'a visible local without anchor cannot go to review')
  const fixedLocal = await draftPage([{ blockType: 'heading', placement: 'end', level: '2', text: 'Local en fija' }], Number(derived.id))
  assert.equal(await status(page(editor, step('submit', fixedLocal))), 409, 'a fixed template publishes no local component')
  const fixedRows = (await payload.findByID({ collection: 'pages', id: fixedLocal.id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { sections: Record<string, unknown>[] }).sections
  const fixedHidden = await page(editor, step('edit', fixedLocal, { sections: hide(fixedRows, () => true, true) }))
  assert.equal((await page(editor, step('submit', fixedHidden))).state, 'in-review', 'hidden, it is kept and does not block')

  // --- Concurrent retries of one promotion answer the same slot (serialized by the authority lock).
  const concurrent = await page(editor, { action: 'create', siteId: 'illapa-pt', content: { title: `Concurrente ${stamp}`, slug: `concurrente-${stamp}`, template: Number(t1.id),
    sections: [{ blockType: 'table', placement: 'end', caption: 'Tabla local' }] } })
  const tableId = ((await payload.findByID({ collection: 'pages', id: concurrent.id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { sections: { instanceId: string }[] }).sections[0]).instanceId
  const current = Number((await payload.db.pool.query('SELECT revision FROM template_resources WHERE template_id = $1', [t1.id])).rows[0].revision)
  const promoteTable = { action: 'promote', id: t1.id, expectedRevision: current, siteId: 'illapa-pt', pageId: concurrent.id, instanceId: tableId, placement: 'start' }
  const [first, again] = await Promise.all([template(admin, promoteTable), template(second, promoteTable)])
  assert.equal(first.slotId, again.slotId)
  assert.equal([first.idempotent, again.idempotent].filter(Boolean).length, 1, 'exactly one preparation')
  assert.equal(Number((await payload.db.pool.query('SELECT count(*)::integer AS n FROM template_promotions WHERE template_id = $1 AND source_instance = $2', [t1.id, tableId])).rows[0].n), 1)
  // M4: retired from the draft before its first publication, a retry resumes the
  // same identity with a new draft (and a new impact), never a silent success.
  const draftNow = (await workspace(t1.id)).body.selected
  const withoutTable = await template(admin, { action: 'edit', id: t1.id, expectedRevision: draftNow.revision, content: { title: structure.title, mode: 'flexible',
    slots: draftNow.structure.slots.filter(slot => slot.slotId !== first.slotId).map(slot => ({ slotId: slot.slotId, label: slot.label })) } })
  assert.deepEqual((await workspace(t1.id)).body.selected.pending, [], 'retired: nothing pending')
  const back = await template(admin, { ...promoteTable, expectedRevision: withoutTable.revision })
  assert.deepEqual([back.resumed, back.slotId, back.revision], [true, first.slotId, withoutTable.revision + 1])
  const resumedSelected = (await workspace(t1.id)).body.selected
  assert.equal(resumedSelected.structure.slots[0].slotId, first.slotId, 'at the requested position')
  assert.deepEqual(resumedSelected.pending.map(item => item.slotId), [first.slotId], 'pending again: review required')
  assert.equal(Number((await payload.db.pool.query('SELECT count(*)::integer AS n FROM template_promotions WHERE template_id = $1', [t1.id])).rows[0].n), 2, 'no second promotion record')
  assert.equal(await status(template(admin, { ...promoteTable, expectedRevision: withoutTable.revision - 1, instanceId: randomUUID() })), 404, 'unknown instance')

  // --- A3: an image withdrawn after publication; hiding its component lets the
  // page be republished; showing it again with another valid image works.
  const publishMedia = async (title: string, background: { r: number; g: number; b: number }) => {
    const bytes = await sharp({ create: { width: 64, height: 48, channels: 3, background } }).png().toBuffer()
    const form = new FormData()
    for (const [key, value] of Object.entries({ siteId: 'illapa-es', title, alt: `${title} alt`, rightsHolder: 'Fixture', license: 'Test only', rightsEvidence: 'Generated fixture' })) form.set(key, value)
    form.set('file', new File([new Uint8Array(bytes)], 'fixture.png', { type: 'image/png' }))
    await payload.db.pool.query("UPDATE media_upload_windows SET opened_at = now() - interval '2 minutes' WHERE actor_id = $1", [editor.id])
    const { id, revision } = await uploadMedia(await createLocalReq({ user: editor }, payload), form)
    for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) await transitionMedia(await createLocalReq({ user }, payload), id, revision, action)
    return { id, revision }
  }
  const firstImage = await publishMedia(`Imagen A ${stamp}`, { r: 200, g: 40, b: 40 })
  const pictured = await publishPage(await page(editor, { action: 'create', siteId: 'illapa-es', content: { title: `Imagen ${stamp}`, summary: 'Resumen', body: rich('Cuerpo'),
    seo: seo('Imagen'), pageKind: 'generic', slug: `imagen-${stamp}`, sections: [{ blockType: 'heading', level: '2', text: 'Con imagen' }, { blockType: 'governed-image', heading: 'Foto', image: firstImage.id }] } }))
  const picturedPath = `/imagen-${stamp}/`
  assert.deepEqual(types(await read('illapa-es', picturedPath)), ['heading', 'image'])
  await transitionMedia(await createLocalReq({ user: publisher }, payload), firstImage.id, firstImage.revision, 'withdraw', 'Licencia terminada')
  assert.equal(await status(readPublicPageV2(payload, 'illapa-es', picturedPath)), 404, 'the withdrawn image takes the page down')
  const picturedRows = await draftRows(pictured.id)
  const hiddenImage = await page(editor, step('edit', await pointer(pictured.id), { sections: hide(picturedRows, row => row.blockType === 'governed-image', true) }))
  assert.equal((await publishPage(hiddenImage)).state, 'published', 'hidden, the retained image no longer blocks review, approval or publication')
  const repaired = await read('illapa-es', picturedPath)
  assert.deepEqual(types(repaired), ['heading'])
  assert.equal((await draftRows(pictured.id)).find(row => row.blockType === 'governed-image')?.image, firstImage.id, 'the data is kept')
  assert.equal(await status(page(editor, step('edit', await pointer(pictured.id), { sections: hide(await draftRows(pictured.id), () => true, false) }))), 400,
    'visible again, the withdrawn image is refused')
  const secondImage = await publishMedia(`Imagen B ${stamp}`, { r: 40, g: 40, b: 200 })
  const replaced = await page(editor, step('edit', await pointer(pictured.id), { sections: (await draftRows(pictured.id)).map(row => {
    const { id: _id, ...rest } = row; void _id
    return row.blockType === 'governed-image' ? { ...rest, image: secondImage.id, hidden: false } : rest
  }) }))
  await publishPage(replaced)
  assert.deepEqual(types(await read('illapa-es', picturedPath)), ['heading', 'image'], 'reactivated with another valid image')
  // A retained reference keeps its site and shape controls.
  const foreignImage = (await payload.db.pool.query(`SELECT m.id FROM media m JOIN sites s ON s.id = m.site_id WHERE s.site_id <> 'illapa-es' LIMIT 1`)).rows[0]
  if (foreignImage) assert.equal(await status(page(editor, step('edit', await pointer(pictured.id), { sections: [{ blockType: 'governed-image', heading: 'x', image: foreignImage.id, hidden: true }] }))), 400, 'hidden, still same-site')
  assert.equal(await status(page(editor, step('edit', await pointer(pictured.id), { sections: [{ blockType: 'governed-image', heading: 'x', image: 999999999, hidden: true }] }))), 400, 'hidden, still an existing medium')

  // --- M5: the linked template is read by ID, whatever its place in the paginated catalog.
  const catalogRead = async (query: string) => {
    const req = await createLocalReq({ user: editor }, payload)
    Object.assign(req, { url: `http://localhost/api/templates/catalog?${query}` })
    return (await templateCatalog(req)).json() as Promise<{ template?: { id: string; version: number } | null; templates?: { id: string }[]; more?: boolean }>
  }
  assert.deepEqual((await catalogRead(`id=${t1.id}`)).template?.id, t1.id)
  const unpublished = await template(admin, { action: 'create', content: { title: `Sin publicar ${stamp}`, mode: 'fixed', slots: [{ type: 'heading', label: 'H' }] } })
  assert.equal((await catalogRead(`id=${unpublished.id}`)).template, null, 'an unpublished template by ID is null, not an error')
  const searched = await catalogRead(`q=${encodeURIComponent(`Otra ${stamp}`)}`)
  assert.deepEqual(searched.templates?.map(item => item.id), [other.id])
  assert.equal(typeof searched.more, 'boolean')

  // --- Revocation: an approval stands only while its author keeps global authority.
  let revoked = await template(admin, { action: 'create', content: { title: `Revocada ${stamp}`, mode: 'fixed', slots: [{ type: 'heading', label: 'H' }] } })
  const thirdAdmin = await person('third-admin', 'administrator')
  revoked = await template(admin, tstep('submit', revoked)); revoked = await template(thirdAdmin, tstep('approve', revoked))
  await payload.update({ collection: 'users', id: thirdAdmin.id, user: admin, overrideAccess: false, data: { role: 'member' } })
  assert.equal(await status(publishTemplate(revoked, admin)), 409)
  assert.equal(await status(template(thirdAdmin, { action: 'create', content: structure })), 403, 'revoked authority is re-read')

  // --- Catalog for editors: published templates only; provenance only for their own page.
  const catalogReq = await createLocalReq({ user: editor }, payload)
  Object.assign(catalogReq, { url: `http://localhost/api/templates/catalog?pageId=${es.id}` })
  const catalog = await (await templateCatalog(catalogReq)).json() as { templates: { id: string; slots: { slotId: string; source?: unknown }[] }[] }
  assert.ok(catalog.templates.some(item => item.id === t1.id) && !catalog.templates.some(item => item.id === revoked.id))
  const outsider = await account('outsider')
  const outsiderReq = await createLocalReq({ user: outsider }, payload)
  Object.assign(outsiderReq, { url: 'http://localhost/api/templates/catalog' })
  assert.equal((await templateCatalog(outsiderReq)).status, 403)

  // --- PostgreSQL: the runtime role cannot forge or alter template evidence.
  const pool = payload.db.pool
  const raw = async (statement: string, values: unknown[] = []) => {
    const client = await pool.connect()
    try { await client.query('BEGIN'); await client.query(statement, values); await client.query('COMMIT'); return 'ok' }
    catch (error) { await client.query('ROLLBACK').catch(() => undefined); return `${(error as { code?: string }).code}: ${(error as Error).message}` } finally { client.release() }
  }
  const refused = async (statement: string, values: unknown[], reason: RegExp, label: string) => {
    const outcome = await raw(statement, values)
    assert.match(outcome, reason, `${label}: ${outcome}`)
  }
  const forged = { mode: 'fixed', slots: [] }
  await refused(`INSERT INTO template_revisions (template_id, revision, structure, structure_hash, title, author_id, origin)
    VALUES ($1, (SELECT max(revision) + 1 FROM template_revisions WHERE template_id = $1), $2::jsonb, encode(sha256(convert_to($2::jsonb::text, 'UTF8')), 'hex'), 'x', $3, 'edit')`,
    [t1.id, JSON.stringify(forged), admin.id], /^42501: Application attestation required/, 'revision naming a real administrator without attestation')
  await refused(`INSERT INTO template_revisions (template_id, revision, structure, structure_hash, title, author_id, origin)
    VALUES ($1, (SELECT max(revision) + 1 FROM template_revisions WHERE template_id = $1), $2::jsonb, encode(sha256(convert_to($2::jsonb::text, 'UTF8')), 'hex'), 'x', $3, 'edit')`,
    [t1.id, JSON.stringify(forged), editor.id], /^23514: Current global template authority required/, 'revision by a site member')
  await refused(`INSERT INTO template_events (template_id, revision, actor_id, action) VALUES ($1, 1, $2, 'approve')`, [t1.id, admin.id],
    /^23514: The author cannot review their own template revision/, 'self-approval in SQL')
  await refused(`INSERT INTO template_events (template_id, revision, actor_id, action) VALUES ($1, 1, $2, 'approve')`, [t1.id, second.id],
    /^23514: Only the submitted revision in review can be approved or rejected/, 'approval of a revision that is not in review')
  await refused(`INSERT INTO template_events (template_id, revision, actor_id, action) VALUES ($1, $2, $3, 'reject')`,
    [revoked.id, revoked.revision, second.id], /^23514: Only the submitted revision in review|^42501: Application attestation required/, 'rejection without attestation')
  await refused(`UPDATE template_publications SET title = 'x' WHERE template_id = $1`, [t1.id], /^(42501: permission denied|23514: Editorial evidence is immutable)/, 'publication update')
  await refused(`DELETE FROM template_publications WHERE template_id = $1`, [t1.id], /^(42501: permission denied|23514: Editorial evidence is immutable)/, 'publication delete')
  await refused(`DELETE FROM templates WHERE id = $1`, [t1.id], /^23514: Global templates are never deleted/, 'template delete')
  await refused(`UPDATE template_resources SET state = 'approved' WHERE template_id = $1`, [revoked.id], /^42501: Template state changes only with an attested decision/, 'state without decision')
  await refused(`DELETE FROM template_page_links WHERE page_id = $1`, [es.id], /^42501: The template ledger changes only/, 'ledger without page revision')
  await refused(`INSERT INTO template_promotions (template_id, slot_id, slot, source_page, source_site, source_instance, source_version, revision, prepared_by)
    SELECT template_id, gen_random_uuid()::text, jsonb_set(slot, '{slotId}', to_jsonb(gen_random_uuid()::text)), source_page, source_site, source_instance, source_version, revision, prepared_by
    FROM template_promotions WHERE template_id = $1 LIMIT 1`, [other.id], /^23(505|514):/, 'forged promotion')
  // A raw publication with a valid shape still needs its attested decision.
  await refused(`INSERT INTO template_publications (template_id, version, revision, structure, structure_hash, title, publisher_id, mode, impact_hash)
    SELECT template_id, (SELECT max(version) + 1 FROM template_publications WHERE template_id = $1), revision, structure, structure_hash, title, $2, 'direct', repeat('0', 64)
    FROM template_revisions WHERE template_id = $1 ORDER BY revision DESC LIMIT 1`, [revoked.id, admin.id], /^42501: A template publication needs its attested publish decision/, 'publication without decision')

  // --- A5: equivalence of the command and PostgreSQL. Every row below carries a
  // VALID application attestation (the shared key), and is still refused because
  // it breaks a rule of the command: state machine, publication = its decision,
  // title, pending promotion, promotion source, provenance and ledger.
  const key = attestationKey()!
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw rows of ad hoc SQL
  type Client = { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, any>[] }>; release: () => void }
  const attested = async (label: string, reason: RegExp, work: (client: Client, sign: <K extends TemplateAttestationKind>(kind: K, row: TemplateAttestedRow<K>) => Promise<unknown>) => Promise<void>, rollbackOnly = false) => {
    const client = await (pool.connect() as Promise<Client>)
    let outcome = 'ok'
    try {
      await client.query('BEGIN')
      const { rows: [context] } = await client.query('SELECT instance, tx FROM illapa_attestation_context()')
      const sign = <K extends TemplateAttestationKind>(kind: K, row: TemplateAttestedRow<K>) =>
        client.query(`SELECT set_config('illapa.attestation', $1, true)`, [templateAttestationValue(key, kind, context.instance, context.tx, row)])
      await work(client, sign)
      if (rollbackOnly) {
        await client.query('SET CONSTRAINTS ALL IMMEDIATE')
        await client.query('ROLLBACK')
      } else await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      outcome = `${(error as { code?: string }).code}: ${(error as Error).message}`
    } finally { client.release() }
    assert.match(outcome, reason, `${label}: ${outcome}`)
  }
  const jsonText = async (client: Client, value: object) => (await client.query('SELECT $1::jsonb::text AS text', [JSON.stringify(value)])).rows[0].text as string
  const event = async (client: Client, sign: Parameters<Parameters<typeof attested>[2]>[1], row: { template: string; revision: number; actor: number; action: string; mode?: string; detail?: object }) => {
    const detail = row.detail ? await jsonText(client, row.detail) : null
    await sign('template_events', { template_id: Number(row.template), revision: row.revision, actor_id: row.actor, action: row.action, mode: row.mode ?? null, detail })
    await client.query('INSERT INTO template_events (template_id, revision, actor_id, action, mode, detail) VALUES ($1, $2, $3, $4, $5, $6::jsonb)',
      [row.template, row.revision, row.actor, row.action, row.mode ?? null, detail])
  }
  let eq = await template(admin, { action: 'create', content: { title: `Equivalencia ${stamp}`, mode: 'flexible', slots: [{ type: 'heading', label: 'H' }] } })
  await attested('approve without submit', /^23514: Only the submitted revision in review/, (client, sign) =>
    event(client, sign, { template: eq.id, revision: eq.revision, actor: second.id, action: 'approve' }))
  eq = await template(admin, tstep('edit', eq, { content: { title: `Equivalencia ${stamp}`, mode: 'flexible', slots: [{ type: 'heading', label: 'H2' }] } }))
  await attested('submit of a revision that is not current', /^23514: Only the current draft or rejected revision/, (client, sign) =>
    event(client, sign, { template: eq.id, revision: eq.revision - 1, actor: admin.id, action: 'submit' }))
  await attested('edit event without its revision', /^23514: A template edit is recorded with the revision/, (client, sign) =>
    event(client, sign, { template: eq.id, revision: eq.revision, actor: admin.id, action: 'edit' }))
  eq = await template(admin, tstep('submit', eq)); eq = await template(second, tstep('approve', eq))
  const eqRevision = (await pool.query('SELECT structure_hash, title FROM template_revisions WHERE template_id = $1 AND revision = $2', [eq.id, eq.revision])).rows[0]
  const publication = async (client: Client, sign: Parameters<Parameters<typeof attested>[2]>[1], row: { actor: number; approver: number | null; mode: string; impact: string; title?: string; version?: number }) => {
    const values = { template_id: Number(eq.id), version: row.version ?? 1, revision: eq.revision, structure_hash: eqRevision.structure_hash, title: row.title ?? eqRevision.title,
      publisher_id: row.actor, approver_id: row.approver, mode: row.mode, impact_hash: row.impact }
    await sign('template_publications', values)
    await client.query(`INSERT INTO template_publications (template_id, version, revision, structure, structure_hash, title, publisher_id, approver_id, mode, impact_hash)
      SELECT template_id, $2, revision, structure, structure_hash, $3, $4, $5, $6, $7 FROM template_revisions WHERE template_id = $1 AND revision = $8`,
      [eq.id, values.version, values.title, row.actor, row.approver, row.mode, row.impact, eq.revision])
  }
  const [impactA, impactB] = ['a'.repeat(64), 'b'.repeat(64)]
  await attested('publication whose decision was direct', /^42501: A template publication needs its attested publish decision/, async (client, sign) => {
    await event(client, sign, { template: eq.id, revision: eq.revision, actor: admin.id, action: 'publish', mode: 'direct', detail: { version: 1, impact: impactA } })
    await publication(client, sign, { actor: admin.id, approver: second.id, mode: 'approved', impact: impactA })
  })
  await attested('publication by another publisher', /^42501: A template publication needs its attested publish decision/, async (client, sign) => {
    await event(client, sign, { template: eq.id, revision: eq.revision, actor: admin.id, action: 'publish', mode: 'approved', detail: { version: 1, impact: impactA } })
    await publication(client, sign, { actor: promotionReviewer.id, approver: second.id, mode: 'approved', impact: impactA })
  })
  await attested('publication of another impact', /^42501: A template publication needs its attested publish decision/, async (client, sign) => {
    await event(client, sign, { template: eq.id, revision: eq.revision, actor: admin.id, action: 'publish', mode: 'approved', detail: { version: 1, impact: impactA } })
    await publication(client, sign, { actor: admin.id, approver: second.id, mode: 'approved', impact: impactB })
  })
  await attested('publication with another title', /^23514: A template publication is the exact stored revision/, async (client, sign) => {
    await event(client, sign, { template: eq.id, revision: eq.revision, actor: admin.id, action: 'publish', mode: 'approved', detail: { version: 1, impact: impactA } })
    await publication(client, sign, { actor: admin.id, approver: second.id, mode: 'approved', impact: impactA, title: 'Otro título' })
  })
  await attested('publish decision without version and impact', /^23514: Only the current revision, approved unless direct/, (client, sign) =>
    event(client, sign, { template: eq.id, revision: eq.revision, actor: admin.id, action: 'publish', mode: 'approved', detail: { pages: 0 } }))
  // A4 in SQL: the pending (resumed) table promotion of t1 is never published directly.
  const t1Now = (await pool.query(`SELECT r.revision, v.structure_hash, v.title, (SELECT max(version) FROM template_publications WHERE template_id = $1) AS version
    FROM template_resources r JOIN template_revisions v ON v.template_id = r.template_id AND v.revision = r.revision WHERE r.template_id = $1`, [t1.id])).rows[0]
  await attested('direct publication of a pending promotion', /^23514: A publication that incorporates a promotion needs an independent approval/, async (client, sign) => {
    const version = Number(t1Now.version) + 1
    await event(client, sign, { template: t1.id, revision: Number(t1Now.revision), actor: admin.id, action: 'publish', mode: 'direct', detail: { version, impact: impactA } })
    await sign('template_publications', { template_id: Number(t1.id), version, revision: Number(t1Now.revision), structure_hash: t1Now.structure_hash, title: t1Now.title,
      publisher_id: admin.id, approver_id: null, mode: 'direct', impact_hash: impactA })
    await client.query(`INSERT INTO template_publications (template_id, version, revision, structure, structure_hash, title, publisher_id, approver_id, mode, impact_hash)
      SELECT template_id, $2, revision, structure, structure_hash, title, $3, NULL, 'direct', $4 FROM template_revisions WHERE template_id = $1 AND revision = $5`,
      [t1.id, version, admin.id, impactA, t1Now.revision])
  })
  // Revisions: provenance unique in the structure, and new only through a recorded promotion.
  const headingOfPictured = String((await draftRows(pictured.id))[0].instanceId)
  const eqStructure = (await pool.query('SELECT structure FROM template_revisions WHERE template_id = $1 AND revision = $2', [eq.id, eq.revision])).rows[0].structure
  const sourced = (slotId: string) => ({ slotId, type: 'heading', schemaVersion: eqStructure.slots[0].schemaVersion, label: 'Promovido', source: { page: pictured.id, instance: headingOfPictured } })
  const revision = async (client: Client, sign: Parameters<Parameters<typeof attested>[2]>[1], structure: object, origin: string) => {
    const { rows: [{ text, hash }] } = await client.query(`SELECT $1::jsonb::text AS text, encode(sha256(convert_to($1::jsonb::text, 'UTF8')), 'hex') AS hash`, [JSON.stringify(structure)])
    const next = Number((await client.query('SELECT max(revision) + 1 AS next FROM template_revisions WHERE template_id = $1', [eq.id])).rows[0].next)
    await sign('template_revisions', { template_id: Number(eq.id), revision: next, author_id: admin.id, origin, structure_hash: hash, title: 'Equivalencia', description: null })
    await client.query(`INSERT INTO template_revisions (template_id, revision, structure, structure_hash, title, author_id, origin) VALUES ($1, $2, $3::jsonb, $4, 'Equivalencia', $5, $6)`,
      [eq.id, next, text, hash, admin.id, origin])
    return next
  }
  await attested('repeated provenance', /^23514: A template structure repeats a slot identity or a provenance/, async (client, sign) => {
    await revision(client, sign, { ...eqStructure, slots: [...eqStructure.slots, sourced(randomUUID()), sourced(randomUUID())] }, 'edit')
  })
  await attested('new provenance without a promotion', /^23514: A new provenance comes from a derivation or a promotion/, async (client, sign) => {
    await revision(client, sign, { ...eqStructure, slots: [...eqStructure.slots, sourced(randomUUID())] }, 'edit')
  })
  const pictureVersions = (await pool.query(`SELECT version_id FROM editorial_revisions WHERE collection = 'pages' AND document_id = $1 ORDER BY version_id::integer`, [pictured.id])).rows
  const esSite = Number((await pool.query(`SELECT id FROM sites WHERE site_id = 'illapa-es'`)).rows[0].id)
  await attested('promotion from a stale page revision', /^23514: A promotion names a local instance of the current revision of its page/, async (client, sign) => {
    const slotId = randomUUID()
    const next = await revision(client, sign, { ...eqStructure, slots: [...eqStructure.slots, sourced(slotId)] }, 'promote')
    const stale = String(pictureVersions[0].version_id)
    await sign('template_promotions', { template_id: Number(eq.id), slot_id: slotId, source_page: pictured.id, source_site: esSite, source_instance: headingOfPictured,
      source_version: stale, revision: next, prepared_by: admin.id })
    await client.query(`INSERT INTO template_promotions (template_id, slot_id, slot, source_page, source_site, source_instance, source_version, revision, prepared_by)
      VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9)`, [eq.id, slotId, JSON.stringify(sourced(slotId)), pictured.id, esSite, headingOfPictured, stale, next, admin.id])
  })
  // Ledger: bound to the native version attested in the transaction (template, site, composition).
  const unattestedVersion = (await pool.query(`SELECT v.id::text AS id,v.version_template_id::text AS template FROM _pages_v v WHERE v.parent_id = $1 AND v.version_template_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM editorial_revisions r WHERE r.collection = 'pages' AND r.document_id = $2 AND r.version_id = v.id::text) ORDER BY v.id DESC LIMIT 1`, [Number(switching.id), switching.id])).rows[0]
  assert.ok(unattestedVersion, 'a publication copy without its own evidence row')
  const nativeCopy = (await payload.findVersions({ collection: 'pages', where: { id: { equals: unattestedVersion.id } }, depth: 0, limit: 1, overrideAccess: true })).docs[0].version
  const exactUsage = pageUsage(nativeCopy.sections)
  assert.ok(exactUsage.instances.length > 0)
  const alternative = unattestedVersion.template === other.id ? t1.id : other.id
  for (const [label, usage, linkedTemplate] of [['exact composition', exactUsage, unattestedVersion.template], ['forged composition', { instances: [] }, unattestedVersion.template],
    ['forged schema version', { instances: exactUsage.instances.map(row => ({ ...row, schemaVersion: 99 })) }, unattestedVersion.template], ['another template', exactUsage, alternative]] as const) {
    const positive = label === 'exact composition'
    await attested(`ledger with ${label}`, positive ? /^ok$/ : /^23514: The template ledger is the composition of its attested page version/, async client => {
      const { rows: [context] } = await client.query('SELECT instance, tx FROM illapa_attestation_context()')
      const row = { collection: 'pages', document_id: switching.id, version_id: unattestedVersion.id, author_id: editor.id, site_id: esSite,
        content_hash: fingerprint(nativeCopy as unknown as Record<string, unknown>, fields('pages'), esSite) }
      await client.query(`SELECT set_config('illapa.attestation', $1, true)`, [attestationValue(key, 'editorial_revisions', context.instance, context.tx, row)])
      await client.query('INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash) VALUES ($1, $2, $3, $4, $5, $6)',
        [row.collection, row.document_id, row.version_id, row.author_id, row.site_id, row.content_hash])
      await client.query(`DELETE FROM template_page_links WHERE page_id = $1 AND slot = 'draft'`, [switching.id])
      await client.query(`INSERT INTO template_page_links (page_id, slot, site_id, version_id, template_id, usage) VALUES ($1, 'draft', $2, $3, $4, $5::jsonb)`,
        [switching.id, esSite, unattestedVersion.id, linkedTemplate, JSON.stringify(usage)])
    }, positive)
  }
  console.log('TER-46/47 integration: authority, review, direct publication, propagation in read, slots per site, retire/restore, hidden, locals, promotion (approved, resumed, unique), derivation, template switch, identities, retained references, revocation, PostgreSQL guards and SQL equivalence passed')
} finally {
  await payload.destroy()
}
