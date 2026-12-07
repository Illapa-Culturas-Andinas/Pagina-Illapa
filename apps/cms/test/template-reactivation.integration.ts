/** TER-46/47 review round 2 · components that a template publication makes
 * effective again, through the real workflows, the public v2 read and
 * PostgreSQL, with the CMS running as illapa_app. Synthetic data on a disposable
 * database seeded by test/unified-e2e-setup.ts + test/ter46-e2e-setup.ts.
 *
 * R2-1  a restored slot, a recovered anchor or fixed → flexible never takes a
 *       working page down: the impact names page and site of every component
 *       whose governed media is no longer available and the publication is
 *       refused, also when the medium is withdrawn after the impact was
 *       reviewed, and while a withdrawal holds the medium. Full cycle: retire
 *       component → withdraw medium → restore → conflict → editorial correction
 *       → publication.
 * R2-2  internal links of retired, restored, hidden and promoted components:
 *       the published index keeps every reference, the read exposes only the
 *       effective ones.
 * R2-4  reading templates (workspace, history, impact) with any template
 *       capability; templates.review / templates.publish / templates.manage are
 *       separate; the page catalog is readable with pages.read. */
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { APIError, createLocalReq, getPayload, type CollectionSlug, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { templateCommand } from '../src/editorial/composition/templates'
import { templateCatalog, templateWorkspace } from '../src/editorial/composition/endpoints'
import { transitionMedia, uploadMedia } from '../src/media/commands'
import { readPublicPageV2 } from '../src/public/v2'
import { PublicReadError } from '../src/public/v1'

const database = new URL(process.env.DATABASE_URL || '')
assert.equal(decodeURIComponent(database.username), 'illapa_app', 'runs as the runtime role')
assert.match(database.pathname, /^\/illapa_disposable_[a-f0-9]{32}$/, 'disposable database required')
const payload = await getPayload({ config })
const stamp = Date.now().toString(36)
const status = async (work: Promise<unknown>) => { try { await work; return 200 } catch (error) { return error instanceof APIError || error instanceof PublicReadError ? error.status : 500 } }
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
const seo = (title: string) => ({ title, description: 'Descripción sintética de ' + title, indexIntent: 'noindex' })
type Doc = { id: string; version: string }
type T = { id: string; revision: number; state: string; version?: number }
type PageRef = { pageId: string; siteId: string; revision: string }
type Impact = { hash: string; incompatible: unknown[]; unavailableMedia?: { page: PageRef; instance: string; slotId: string | null; media: string[] }[] }
type Row = Record<string, unknown>

try {
  const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
  const account = async (name: string) => ({ ...(await payload.find({ collection: 'users', where: { email: { equals: `${prefix}-${name}@example.test` } }, overrideAccess: true, depth: 0, limit: 1 })).docs[0], collection: 'users' as const }) as TypedUser
  const admin = await account('admin'), admin2 = await account('admin2'), editor = await account('editor'), reviewer = await account('reviewer'), publisher = await account('publisher')
  assert.ok(admin.id && admin2.id && editor.id, 'seeded accounts required (unified-e2e-setup.ts + ter46-e2e-setup.ts)')
  const fields = payload.collections['pages' as CollectionSlug].config.custom?.illapaEditorial?.contentFields
  const page = async (user: TypedUser, input: object) => editorialCommand(await createLocalReq({ user }, payload), 'pages', fields, input) as Promise<Doc & { state: string }>
  const step = (action: string, doc: Doc, content?: object) => ({ action, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
  const publishPage = async (doc: Doc) => { await page(editor, step('submit', doc)); await page(reviewer, step('approve', doc)); return page(publisher, step('publish', doc)) }
  const pointer = async (id: string): Promise<Doc> => ({ id, version: (await payload.db.pool.query(`SELECT version_id FROM editorial_resources WHERE collection = 'pages' AND document_id = $1`, [id])).rows[0].version_id })
  const draftRows = async (id: string) => (await payload.findByID({ collection: 'pages', id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { sections: Row[] }).sections
  const clean = (row: Row) => { const { id: _id, ...rest } = row; void _id; return rest }
  const editRows = async (id: string, change: (row: Row) => Row) => page(editor, step('edit', await pointer(id), { sections: (await draftRows(id)).map(row => change(clean(row))) }))
  const template = async (user: TypedUser, input: object) => templateCommand(await createLocalReq({ user }, payload), input) as Promise<T>
  const tstep = (action: string, doc: T, extra: object = {}) => ({ action, id: doc.id, expectedRevision: doc.revision, ...extra })
  const workspace = async (id: string | null, user: TypedUser = admin) => {
    const req = await createLocalReq({ user }, payload)
    Object.assign(req, { url: `http://localhost/api/templates/workspace${id ? `?id=${id}` : ''}` })
    const response = await templateWorkspace(req)
    return { status: response.status, body: await response.json() as { can?: Record<string, boolean>; selected: { revision: number; state: string; impact: Impact; structure: { mode: string; slots: { slotId: string; label: string; type: string }[] } } } }
  }
  const impactOf = async (id: string) => (await workspace(id)).body.selected.impact
  const publishTemplate = async (doc: T, user: TypedUser = admin, hash?: string) =>
    template(user, tstep('publish', doc, { impactHash: hash ?? (await impactOf(doc.id)).hash, direct: true }))
  const edit = (doc: T, mode: string, slots: { slotId: string; label: string }[]) => template(admin, tstep('edit', doc, { content: { title: `Reactivación ${stamp}`, mode, slots } }))
  const read = async (siteId: string, pathname: string) => readPublicPageV2(payload, siteId, pathname) as Promise<{ components: (Row & { type: string; instance?: { id: string } })[] }>
  const types = async (siteId: string, pathname: string) => (await read(siteId, pathname)).components.slice(1).map(component => component.type)
  const publishMedia = async (title: string, shade: number) => {
    const bytes = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: shade, g: 90, b: 255 - shade } } }).png().toBuffer()
    const form = new FormData()
    for (const [key, value] of Object.entries({ siteId: 'illapa-es', title, alt: `${title} alt`, rightsHolder: 'Fixture', license: 'Test only', rightsEvidence: 'Generated fixture' })) form.set(key, value)
    form.set('file', new File([new Uint8Array(bytes)], 'fixture.png', { type: 'image/png' }))
    await payload.db.pool.query("UPDATE media_upload_windows SET opened_at = now() - interval '2 minutes' WHERE actor_id = $1", [editor.id])
    const { id, revision } = await uploadMedia(await createLocalReq({ user: editor }, payload), form)
    for (const [user, action] of [[editor, 'submit'], [reviewer, 'approve'], [publisher, 'publish']] as const) await transitionMedia(await createLocalReq({ user }, payload), id, revision, action)
    return { id, revision }
  }
  const withdraw = async (medium: { id: number; revision: string }) => transitionMedia(await createLocalReq({ user: publisher }, payload), medium.id, medium.revision, 'withdraw', 'Licencia terminada (prueba)')

  // R2_SECTIONS=r21,r22,r24 selects sections (all by default), e.g. to show each fails before its fix.
  const selected = (process.env.R2_SECTIONS ?? 'r21,r22,r24').split(',')
  // ===================== R2-1: reactivated components and their media =====================
  if (selected.includes('r21')) {
  let t = await template(admin, { action: 'create', content: { title: `Reactivación ${stamp}`, mode: 'flexible', slots: [
    { type: 'heading', label: 'Título' }, { type: 'faq', label: 'Preguntas' }, { type: 'governed-image', label: 'Foto' }] } })
  t = await publishTemplate(t)
  const [title, faq, photo] = (await workspace(t.id)).body.selected.structure.slots.map(slot => slot.slotId)
  const slotsOf = (...ids: string[]) => ids.map(slotId => ({ slotId, label: slotId === title ? 'Título' : slotId === faq ? 'Preguntas' : 'Foto' }))
  const first = await publishMedia(`R2 imagen A ${stamp}`, 30)
  const pathname = `/reactivacion-${stamp}/`
  const pictured = await publishPage(await page(editor, { action: 'create', siteId: 'illapa-es', content: { title: `Reactivación ${stamp}`, summary: 'Resumen', body: rich('Cuerpo'),
    seo: seo('Reactivación'), pageKind: 'generic', slug: `reactivacion-${stamp}`, template: Number(t.id), sections: [
      { blockType: 'heading', slot: title, level: '2', text: 'Con imagen' },
      { blockType: 'faq', slot: faq, items: [{ question: '¿Uno?', answer: 'Sí' }] },
      { blockType: 'governed-image', slot: photo, heading: 'Foto de plantilla', image: first.id },
      { blockType: 'governed-image', placement: 'after', anchor: faq, heading: 'Foto local', image: first.id }] } }))
  assert.deepEqual(await types('illapa-es', pathname), ['heading', 'faq', 'image', 'image'])
  // Retire the photo slot and the FAQ (the local loses its anchor), then withdraw the medium.
  t = await edit(t, 'flexible', slotsOf(title))
  t = await publishTemplate(t)
  assert.deepEqual(await types('illapa-es', pathname), ['heading'], 'retired slot and anchorless local are not shown')
  await withdraw(first)
  assert.deepEqual(await types('illapa-es', pathname), ['heading'], 'the page still works: the withdrawn medium is not effective')

  let current = ['heading']
  const slots = (ids: string[]) => slotsOf(...ids)
  const blocked = async (label: string, mode: string, ids: string[], instances: number) => {
    t = await edit(t, mode, slots(ids))
    const impact = await impactOf(t.id)
    assert.equal(await status(publishTemplate(t, admin, impact.hash)), 409, `${label}: publication refused`)
    assert.deepEqual(await types('illapa-es', pathname), current, `${label}: the public page is untouched`)
    const conflicts = impact.unavailableMedia ?? []
    assert.equal(conflicts.length, instances, `${label}: impact reports every reactivated component without media`)
    for (const item of conflicts) {
      assert.deepEqual([item.page.pageId, item.page.siteId, item.page.revision], [pictured.id, 'illapa-es', 'published'], `${label}: page and site`)
      assert.deepEqual(item.media, [String(first.id)])
    }
    return impact
  }
  // Still anchorless (FAQ retired): nothing becomes effective, nothing to report.
  t = await edit(t, 'flexible', slotsOf(title))
  assert.deepEqual((await impactOf(t.id)).unavailableMedia ?? [], [])
  await blocked('local recovers its anchor', 'flexible', [title, faq], 1)
  await blocked('slot restored', 'fixed', [title, photo], 1)
  await blocked('both', 'flexible', [title, faq, photo], 2)
  // Fixed → flexible: publish a fixed structure with the anchor, then make it flexible.
  t = await edit(t, 'fixed', slotsOf(title, faq))
  t = await publishTemplate(t)
  assert.deepEqual(await types('illapa-es', pathname), ['heading', 'faq'], 'a fixed template publishes no local')
  current = ['heading', 'faq']
  await blocked('fixed → flexible', 'flexible', [title, faq], 1)
  // The same restoration through the restore command (published version 1).
  t = await template(admin, tstep('restore', t, { version: 1 }))
  assert.equal((await impactOf(t.id)).unavailableMedia?.length, 2, 'restore of version 1 is checked like any candidate')
  assert.equal(await status(publishTemplate(t)), 409)

  // Editorial correction on the page: another medium for the slot, the local hidden.
  const second = await publishMedia(`R2 imagen B ${stamp}`, 120)
  const corrected = await editRows(pictured.id, row => row.blockType !== 'governed-image' ? row : row.slot ? { ...row, image: second.id } : { ...row, hidden: true })
  // The page is linked to a fixed template today: the hidden local does not block it.
  assert.equal((await publishPage(corrected)).state, 'published')
  const fresh = await impactOf(t.id)
  assert.deepEqual(fresh.unavailableMedia, [], 'corrected page: no conflict')
  // Race 1: the medium is withdrawn after the impact was reviewed → refused on publication.
  await withdraw(second)
  assert.equal(await status(publishTemplate(t, admin, fresh.hash)), 409, 'recomputed in the publication transaction')
  assert.deepEqual(await types('illapa-es', pathname), ['heading', 'faq'])
  const third = await publishMedia(`R2 imagen C ${stamp}`, 200)
  await publishPage(await editRows(pictured.id, row => row.blockType === 'governed-image' && row.slot ? { ...row, image: third.id } : row))
  // Race 2: a withdrawal in flight holds the medium (FOR UPDATE, as media/commands.ts):
  // the publication waits for it instead of reading a stale availability.
  const holder = await payload.db.pool.connect()
  try {
    await holder.query('BEGIN')
    await holder.query('SELECT id FROM media WHERE id = $1 FOR UPDATE', [third.id])
    let settled = false
    const publication = publishTemplate(t).then(result => { settled = true; return result })
    await new Promise(resolve => setTimeout(resolve, 1500))
    assert.equal(settled, false, 'the publication waits for the medium lock')
    await holder.query('ROLLBACK')
    t = await publication
  } finally { holder.release() }
  assert.equal(t.state, 'published')
  const restored = await read('illapa-es', pathname)
  assert.deepEqual(restored.components.slice(1).map(component => component.type), ['heading', 'faq', 'image'], 'restored with the corrected data; the hidden local stays hidden')
  assert.ok(!JSON.stringify(restored).includes('Foto local'))
  // A withdrawal after the publication behaves like any governed withdrawal: fail-closed.
  await withdraw(third)
  assert.equal(await status(readPublicPageV2(payload, 'illapa-es', pathname)), 404, 'a later withdrawal takes the page down (no stale image is served)')
  console.log('R2-1: reactivation by restored slot, recovered anchor, fixed → flexible and restore; page and site reported; races; correction cycle passed')
  }

  // ===================== R2-2: internal links of reactivated components =====================
  let provenance: { template: string; page: string } | null = null
  if (selected.includes('r22')) {
  const target = await publishPage(await page(editor, { action: 'create', siteId: 'illapa-es', content: { title: `Destino enlazado ${stamp}`, summary: 'Resumen', body: rich('Cuerpo'),
    seo: seo('Destino enlazado'), pageKind: 'generic', slug: `destino-enlazado-${stamp}`, sections: [{ blockType: 'heading', level: '2', text: 'Destino' }] } }))
  const targetPath = `/destino-enlazado-${stamp}/`
  let lt = await template(admin, { action: 'create', content: { title: `Enlaces ${stamp}`, mode: 'flexible', slots: [{ type: 'heading', label: 'Título' }, { type: 'links', label: 'Enlaces' }] } })
  lt = await publishTemplate(lt)
  const [lTitle, lLinks] = (await workspace(lt.id)).body.selected.structure.slots.map(slot => slot.slotId)
  const linksPath = `/con-enlaces-${stamp}/`
  const internal = (label: string) => ({ label, kind: 'internal', page: Number(target.id) })
  const linked = await publishPage(await page(editor, { action: 'create', siteId: 'illapa-es', content: { title: `Con enlaces ${stamp}`, summary: 'Resumen 1', body: rich('Cuerpo'),
    seo: seo('Con enlaces'), pageKind: 'generic', slug: `con-enlaces-${stamp}`, template: Number(lt.id), sections: [
      { blockType: 'heading', slot: lTitle, level: '2', text: 'Enlaces' },
      { blockType: 'links', slot: lLinks, items: [internal('Ir al destino')] },
      { blockType: 'links', placement: 'end', hidden: true, items: [internal('Enlace oculto')] }] } }))
  const linksOf = async () => (await read('illapa-es', linksPath)).components.filter(component => component.type === 'links') as unknown as { items: { kind: string; label: string; target?: { pathname: string } }[] }[]
  assert.deepEqual((await linksOf()).map(component => component.items.map(item => item.target?.pathname)), [[targetPath]])
  assert.ok(!JSON.stringify(await read('illapa-es', linksPath)).includes('Enlace oculto'), 'a hidden component exposes neither its label nor its link')
  // Retire the links slot, republish the page (only the summary changes), restore the slot.
  lt = await template(admin, tstep('edit', lt, { content: { title: `Enlaces ${stamp}`, mode: 'flexible', slots: [{ slotId: lTitle, label: 'Título' }] } }))
  lt = await publishTemplate(lt)
  assert.deepEqual(await linksOf(), [])
  await publishPage(await page(editor, step('edit', await pointer(linked.id), { summary: 'Resumen 2' })))
  const index = async () => (await payload.db.pool.query(`SELECT field_path FROM content_links WHERE collection = 'pages' AND document_id = $1 AND slot = 'published'
    AND target_collection = 'pages' AND target_id = $2 ORDER BY field_path`, [linked.id, target.id])).rows.map(row => row.field_path)
  assert.deepEqual(await index(), ['sections.items.page'], 'the published index keeps the retained (and hidden) references')
  lt = await template(admin, tstep('restore', lt, { version: 1 }))
  lt = await publishTemplate(lt)
  assert.deepEqual((await linksOf()).map(component => component.items.map(item => [item.label, item.target?.pathname])), [[['Ir al destino', targetPath]]],
    'the restored component recovers its internal link without republishing the page')
  assert.ok(!JSON.stringify(await read('illapa-es', linksPath)).includes('Enlace oculto'), 'the hidden component is still not exposed')
  // Promotion of a local links component: the link follows the instance.
  const localLinks = await publishPage(await page(editor, step('edit', await pointer(linked.id), { sections: (await draftRows(linked.id)).map(row => clean(row.hidden ? { ...row, hidden: false } : row)) })))
  assert.equal((await linksOf()).length, 2)
  const localId = String((await draftRows(localLinks.id)).find(row => row.blockType === 'links' && !row.slot)!.instanceId)
  let promoted = await template(admin, tstep('promote', lt, { siteId: 'illapa-es', pageId: linked.id, instanceId: localId, placement: 'end', label: 'Más enlaces' }))
  promoted = await template(admin, tstep('submit', promoted)); promoted = await template(admin2, tstep('approve', promoted))
  promoted = await template(admin, tstep('publish', promoted, { impactHash: (await impactOf(promoted.id)).hash }))
  const afterPromotion = (await read('illapa-es', linksPath)).components.filter(component => component.type === 'links') as unknown as { instance: { id: string; origin: string }; items: { target?: { pathname: string } }[] }[]
  assert.deepEqual(afterPromotion.map(component => [component.instance.origin, component.items[0]?.target?.pathname]), [['template', targetPath], ['template', targetPath]],
    'the promoted instance keeps its internal link')
  // Unpublished or foreign targets are never exposed by the index.
  assert.equal(JSON.stringify(await read('illapa-es', linksPath)).split(targetPath).length - 1, 2)
  provenance = { template: lt.id, page: linked.id }
  console.log('R2-2: internal links of retired, restored, hidden and promoted components passed')
  }

  // ===================== R2-4: separate read, review and publication =====================
  if (selected.includes('r24')) {
  const role = async (name: string, capabilities: string[]) => payload.create({ collection: 'authorization-roles', user: admin, overrideAccess: false,
    data: { name: `${name} ${stamp}`, scope: 'global', capabilities } as never })
  const person = async (name: string, roleId: number | string) => {
    const user = await payload.create({ collection: 'users', user: admin, overrideAccess: false, data: { email: `r24-${name}-${stamp}@example.test`, password: 'r24-integration-disposable-password', role: 'member' } as never })
    await payload.create({ collection: 'global-grants', user: admin, overrideAccess: false, data: { user: user.id, role: roleId } as never })
    return { ...user, collection: 'users' as const } as TypedUser
  }
  const reviewerOnly = await person('revisor', (await role('Revisión de plantillas', ['templates.review'])).id)
  const publisherOnly = await person('publicador', (await role('Publicación de plantillas', ['templates.publish'])).id)
  const authorOnly = await person('autor', (await role('Autoría de plantillas', ['templates.manage'])).id)
  let flow = await template(authorOnly, { action: 'create', content: { title: `Separación ${stamp}`, mode: 'fixed', slots: [{ type: 'heading', label: 'H' }] } })
  for (const [user, can] of [[reviewerOnly, { manage: false, review: true, publish: false, direct: false }], [publisherOnly, { manage: false, review: false, publish: true, direct: false }],
    [authorOnly, { manage: true, review: false, publish: false, direct: false }]] as const) {
    const opened = await workspace(flow.id, user)
    assert.equal(opened.status, 200, 'any template capability reads the workspace, history and impact')
    assert.deepEqual(opened.body.can, can)
    assert.ok(opened.body.selected.impact?.hash, 'with the impact it decides on')
  }
  assert.equal((await workspace(flow.id, editor)).status, 403, 'a site role never reads global templates')
  assert.equal(await status(template(reviewerOnly, tstep('edit', flow, { content: { title: 'x', mode: 'fixed', slots: [] } }))), 403, 'reviewing grants no edition')
  assert.equal(await status(template(publisherOnly, tstep('submit', flow))), 403)
  flow = await template(authorOnly, tstep('submit', flow))
  assert.equal(await status(template(publisherOnly, tstep('approve', flow))), 403, 'publishing grants no review')
  flow = await template(reviewerOnly, tstep('approve', flow))
  const flowImpact = await impactOf(flow.id)
  assert.equal(await status(template(reviewerOnly, tstep('publish', flow, { impactHash: flowImpact.hash }))), 403, 'reviewing grants no publication')
  flow = await template(publisherOnly, tstep('publish', flow, { impactHash: flowImpact.hash }))
  assert.equal(flow.state, 'published')
  assert.deepEqual((await payload.db.pool.query('SELECT mode, publisher_id, approver_id FROM template_publications WHERE template_id = $1', [flow.id])).rows,
    [{ mode: 'approved', publisher_id: publisherOnly.id, approver_id: reviewerOnly.id }])
  // The catalog of a page's components: page readers of the site (presets reviewer and publisher).
  const esPage = provenance?.page ?? String((await payload.db.pool.query(`SELECT r.document_id FROM editorial_resources r JOIN sites s ON s.id = r.site_id
    WHERE r.collection = 'pages' AND s.site_id = 'illapa-es' LIMIT 1`)).rows[0].document_id)
  const catalogQuery = `id=${provenance?.template ?? flow.id}&pageId=${esPage}`
  for (const user of [editor, reviewer, publisher]) {
    const req = await createLocalReq({ user }, payload)
    Object.assign(req, { url: `http://localhost/api/templates/catalog?${catalogQuery}` })
    const response = await templateCatalog(req)
    assert.equal(response.status, 200, 'pages.read on the site reads the catalog')
    const body = await response.json() as { template: { slots: { source?: unknown }[] } }
    if (provenance) assert.ok(body.template.slots.some(slot => slot.source), 'and the provenance of the page it reads')
  }
  const outsider = await account('outsider')
  const outsiderReq = await createLocalReq({ user: outsider }, payload)
  Object.assign(outsiderReq, { url: `http://localhost/api/templates/catalog?${catalogQuery}` })
  assert.equal((await templateCatalog(outsiderReq)).status, 403, 'no page reading on any site: refused')
  // PostgreSQL applies the same split (the runtime role reads the definition, it cannot execute it).
  const mapping = (await payload.db.pool.query(`SELECT prosrc FROM pg_proc WHERE proname = 'illapa_template_capability_for'`)).rows[0]?.prosrc as string
  assert.match(mapping, /'approve', 'reject', 'return'\) THEN 'templates\.review'/)
  assert.match(mapping, /'publish'\) THEN 'templates\.publish'/)
  console.log('R2-4: read with any template capability; separate review, publication and authoring; page catalog with pages.read passed')
  }
} finally {
  await payload.destroy()
}
