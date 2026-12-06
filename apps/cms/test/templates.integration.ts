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
 * and the raw PostgreSQL protections of the new tables for the runtime role. */
import assert from 'node:assert/strict'
import { APIError, createLocalReq, getPayload, type CollectionSlug, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { templateCommand } from '../src/editorial/composition/templates'
import { templateCatalog, templateWorkspace } from '../src/editorial/composition/endpoints'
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
type T = { id: string; revision: number; state: string; version?: number; slotId?: string; idempotent?: boolean }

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
  const workspace = async (id: string, user: TypedUser = admin) => {
    const req = await createLocalReq({ user }, payload)
    Object.assign(req, { url: `http://localhost/api/templates/workspace?id=${id}` })
    const response = await templateWorkspace(req)
    return { status: response.status, body: await response.json() as { selected: { impact: { hash: string; pages: unknown[]; sites: { siteId: string }[]; removed: { slotId: string; pages: unknown[] }[]; adopted: unknown[] }; structure: { slots: { slotId: string; type: string; label: string }[] }; restorable: unknown[] } } }
  }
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
  assert.deepEqual(faqOf(before['illapa-es']).instance, { id: faqOf(before['illapa-es']).instance.id, origin: 'template', slotId: faq })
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

  // --- Promotion of the ES local list to the template.
  const promote = { siteId: 'illapa-es', pageId: es.id, instanceId: locals.es, placement: 'end', label: 'Consejos' }
  assert.equal(await status(template(editor, tstep('promote', t1, promote))), 403)
  const prepared = await template(admin, tstep('promote', t1, promote))
  assert.ok(prepared.slotId && prepared.revision === t1.revision + 1)
  const retry = await template(admin, tstep('promote', t1, promote))
  assert.deepEqual([retry.idempotent, retry.slotId, retry.revision], [true, prepared.slotId, prepared.revision], 'a retry answers the same promotion')
  for (const siteId of Object.keys(pages)) assert.ok(!(await read(siteId, pathname)).components.some(component => component.instance?.slotId === prepared.slotId), 'prepared, not published')
  const promotedImpact = (await workspace(t1.id)).body.selected.impact
  assert.equal(promotedImpact.adopted.length, 2, 'draft and published revision of the source page adopt their instance')
  t1 = await publishTemplate({ ...t1, revision: prepared.revision }, admin, true)
  const esPromoted = await read('illapa-es', pathname)
  const lists = esPromoted.components.filter(component => component.type === 'list')
  assert.equal(lists.length, 1, 'no duplication')
  assert.deepEqual(lists[0].instance, { id: locals.es, origin: 'template', slotId: prepared.slotId })
  assert.equal(esPromoted.components.at(-1)?.type, 'list', 'at the slot position')
  assert.ok(!(await read('illapa-en', pathname)).components.some(component => component.type === 'list'), 'other pages inherit it hidden and empty')
  // Another site activates the new slot with its own data.
  const enNow = (await payload.db.pool.query(`SELECT version_id FROM editorial_resources WHERE collection = 'pages' AND document_id = $1`, [pages['illapa-en'].id])).rows[0]
  const enDraft = await payload.findByID({ collection: 'pages', id: pages['illapa-en'].id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { sections: Record<string, unknown>[] }
  const en = await page(editor, step('edit', { id: pages['illapa-en'].id, version: enNow.version_id }, { sections: [...hide(enDraft.sections, () => false, false),
    { blockType: 'list', slot: prepared.slotId, style: 'number', items: [{ text: 'English tip' }] }] }))
  assert.equal((await publishPage(en)).state, 'published')
  const enList = (await read('illapa-en', pathname)).components.find(component => component.type === 'list') as { items: string[] }
  assert.deepEqual(enList.items, ['English tip'])
  // Promoting to a template the page is not linked to keeps the local instance where it is.
  let other = await template(admin, { action: 'create', content: { title: `Otra ${stamp}`, mode: 'fixed', slots: [{ type: 'heading', label: 'Título' }] } })
  other = await template(admin, tstep('promote', other, promote))
  other = await publishTemplate(other, admin, true)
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
    /^42501: Application attestation required/, 'approval without attestation')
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
  console.log('TER-46/47 integration: authority, review, direct publication, propagation in read, slots per site, retire/restore, hidden, locals, promotion, derivation, revocation and PostgreSQL guards passed')
} finally {
  await payload.destroy()
}
