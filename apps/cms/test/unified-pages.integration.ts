import assert from 'node:assert/strict'
import { APIError, createLocalReq, getPayload, type CollectionSlug } from 'payload'
import config from './editorial.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { editorialCommand } from '../src/editorial/workflow'
import { readPublicPageV2 } from '../src/public/v2'
import { moveRow } from '../src/editorial/composition/reorder'
import { PublicReadError, readPublicContent } from '../src/public/v1'
import { isPublicPageV2 } from '../../../packages/contracts/public-page-v2'

// ADR-007 vertical slice through the real workflow, PostgreSQL authority and
// public projection. Runs on the disposable fixture DB after setup-editorial.ts.
assert.equal(new URL(process.env.DATABASE_URL || '').pathname, '/illapa_editorial_test')
const payload = await getPayload({ config })
const password = 'disposable-unified-pages-password'
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
const status = async (promise: Promise<unknown>) => { try { await promise; return 200 } catch (error) { return error instanceof APIError || error instanceof PublicReadError ? error.status : 500 } }

try {
  const existing = (await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
  const admin = { ...(existing ?? await provisionAdministrator(payload, 'unified-admin@example.test', password)), collection: 'users' as const }
  const makeUser = async (name: string) => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false, data: { email: `unified-${name}@example.test`, password, role: 'member' } }), collection: 'users' as const })
  const editor = await makeUser('editor'); const reviewer = await makeUser('reviewer'); const publisher = await makeUser('publisher'); const outsider = await makeUser('outsider')
  const markets = [['unified-en', 'en'], ['unified-es', 'es'], ['unified-pt', 'pt']] as const
  const sites: Record<string, { id: number; siteId: string }> = {}
  for (const [siteId, locale] of markets) {
    sites[siteId] = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId, name: siteId, primaryLocale: locale, market: 'global', status: 'active' } })
    for (const [user, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
      await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: sites[siteId].id, role } })
    }
  }
  const call = async (user: typeof editor, slug: string, input: object) => {
    const fields = payload.collections[slug as CollectionSlug]?.config.custom?.illapaEditorial?.contentFields
    assert.ok(Array.isArray(fields))
    return editorialCommand(await createLocalReq({ user }, payload), slug, fields, input) as Promise<{ id: string; version: string; state: string }>
  }
  const action = (name: string, doc: { id: string; version: string }, content?: object) => ({ action: name, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
  const publish = async (slug: string, doc: { id: string; version: string }) => {
    await call(editor, slug, action('submit', doc)); await call(reviewer, slug, action('approve', doc)); return call(publisher, slug, action('publish', doc))
  }
  const seo = (title: string) => ({ title, description: 'Descripción sintética de ' + title, indexIntent: 'noindex' })

  const published: Record<string, string> = {}
  const livePages: Record<string, { id: string; version: string }> = {}
  for (const [siteId, locale] of markets) {
    // Dynamic categories, created without code or schema changes.
    const root = await call(editor, 'categories', { action: 'create', siteId, content: { title: locale === 'en' ? 'Destinations' : locale === 'pt' ? 'Destinos' : 'Destinos', slug: locale === 'en' ? 'destinations' : 'destinos' } })
    const child = await call(editor, 'categories', { action: 'create', siteId, content: { title: 'Cusco', slug: 'cusco', parent: Number(root.id) } })
    await publish('categories', root); await publish('categories', child)
    const base = locale === 'en' ? '/destinations' : '/destinos'
    const content = {
      title: `Machu Picchu ${locale}`, summary: `Resumen ${locale}`, body: rich(`Introducción ${locale}`), pathname: '/ignored-by-server/',
      seo: seo(`Machu Picchu ${locale}`), pageKind: 'generic', slug: 'Machu Picchu', primaryCategory: Number(child.id),
      sections: [
        { blockType: 'heading', level: '2', text: `Cómo llegar ${locale}` },
        { blockType: 'rich-text', body: rich(`Texto ${locale}`) },
        { blockType: 'faq', items: [{ question: `¿Pregunta ${locale}?`, answer: `Respuesta ${locale}` }] },
        { blockType: 'video', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: `Vídeo ${locale}` },
        { blockType: 'list', style: 'number', items: [{ text: 'Uno' }, { text: 'Dos' }] },
        { blockType: 'links', items: [{ label: 'Perú', kind: 'external', url: 'https://www.peru.travel/' }] },
        { blockType: 'itinerary', stages: [{ day: 1, title: 'Llegada', description: 'Traslado' }, { day: 2, title: 'Visita', description: 'Ciudadela' }] },
        { blockType: 'table', caption: 'Horarios', columns: [{ label: 'Día' }, { label: 'Hora' }], rows: [{ cells: [{ value: 'Lunes' }, { value: '06:00' }] }] },
      ],
    }
    const page = await call(editor, 'pages', { action: 'create', siteId, content })
    // The server derives and normalizes the route; the typed pathname is ignored.
    const draft = await payload.findByID({ collection: 'pages', id: page.id, draft: true, overrideAccess: true, depth: 0 })
    assert.equal(draft.pathname, `${base}/cusco/machu-picchu/`)
    assert.equal(draft.slug, 'machu-picchu')
    // Reordering and persistence: move the FAQ first, save, reload exactly.
    const reordered = [content.sections[2], ...content.sections.filter((_, at) => at !== 2)]
    const edited = await call(editor, 'pages', action('edit', page, { sections: reordered }))
    const reloaded = await payload.findByID({ collection: 'pages', id: page.id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { sections: { blockType: string }[] }
    assert.deepEqual(reloaded.sections.map(row => row.blockType), reordered.map(row => row.blockType))
    // Self-approval stays forbidden.
    await call(editor, 'pages', action('submit', edited))
    assert.equal(await status(call(editor, 'pages', action('approve', edited))), 403)
    await call(reviewer, 'pages', action('approve', edited)); livePages[siteId] = await call(publisher, 'pages', action('publish', edited))
    published[siteId] = `${base}/cusco/machu-picchu/`
  }

  // Public v2 per market: isolated content, typed components, no cross-site leakage.
  for (const [siteId, locale] of markets) {
    const page = await readPublicPageV2(payload, siteId, published[siteId])
    assert.ok(isPublicPageV2(page))
    assert.equal(page.title, `Machu Picchu ${locale}`)
    assert.deepEqual(page.components.map(component => component.type), ['rich-text', 'faq', 'heading', 'rich-text', 'video', 'list', 'links', 'itinerary', 'table'])
    // TER-46/47 (2.1.0): free page components name their local instance (additive).
    const { instance: faqInstance, ...faq } = page.components.find(component => component.type === 'faq')!
    assert.deepEqual(faq, { type: 'faq', items: [{ question: `¿Pregunta ${locale}?`, answer: `Respuesta ${locale}` }] })
    assert.equal(faqInstance?.origin, 'local'); assert.match(faqInstance?.id ?? '', /^[0-9a-f-]{36}$/)
    const { instance: _video, ...video } = page.components.find(component => component.type === 'video')!
    assert.equal(_video?.origin, 'local')
    assert.deepEqual(video, { type: 'video', provider: 'youtube', videoId: 'dQw4w9WgXcQ', title: `Vídeo ${locale}` })
    assert.deepEqual(page.composition, { page: { id: page.composition!.page.id, version: page.composition!.page.version }, template: null })
    // v1 stays frozen: the unified page is not representable there.
    assert.equal(await status(readPublicContent(payload, siteId, published[siteId])), 404)
  }
  assert.equal(await status(readPublicPageV2(payload, 'unified-pt', '/destinations/cusco/machu-picchu/')), 404, 'English route must not resolve on the Portuguese site')

  // Server validation of components.
  const es = 'unified-es'
  const bad = async (sections: object[]) => status(call(editor, 'pages', { action: 'create', siteId: es, content: { title: 'Inválida', slug: 'invalida-' + Math.random().toString(36).slice(2, 8), sections } }))
  assert.equal(await bad([{ blockType: 'video', url: 'https://evil.example/watch?v=dQw4w9WgXcQ', title: 'x' }]), 400)
  assert.equal(await bad([{ blockType: 'links', items: [{ label: 'x', kind: 'external', url: 'https://localhost/x' }] }]), 400)
  assert.equal(await bad([{ blockType: 'links', items: [{ label: 'x', kind: 'external', url: 'http://example.org/x' }] }]), 400)
  assert.equal(await bad([{ blockType: 'table', caption: 'x', columns: [{ label: 'a' }], rows: [{ cells: [{ value: '1' }, { value: '2' }] }] }]), 400)
  assert.equal(await bad([{ blockType: 'unknown' }]), 400)

  // Routes: duplicates, reserved segments, category collisions, depth, cross-site parents.
  const esCategories = await payload.find({ collection: 'categories', where: { site: { equals: sites[es].id } }, overrideAccess: true, depth: 0 })
  const cusco = esCategories.docs.find(doc => doc.slug === 'cusco')!
  const destinos = esCategories.docs.find(doc => doc.slug === 'destinos')!
  assert.equal(await status(call(editor, 'pages', { action: 'create', siteId: es, content: { title: 'Duplicada', slug: 'machu-picchu', primaryCategory: cusco.id } })), 409)
  assert.equal(await status(call(editor, 'pages', { action: 'create', siteId: es, content: { title: 'Admin', slug: 'admin' } })), 400)
  assert.equal(await status(call(editor, 'pages', { action: 'create', siteId: es, content: { title: 'Choque', slug: 'cusco', primaryCategory: destinos.id } })), 409)
  const ptCusco = (await payload.find({ collection: 'categories', where: { and: [{ site: { equals: sites['unified-pt'].id } }, { slug: { equals: 'cusco' } }] }, overrideAccess: true, depth: 0 })).docs[0]
  assert.equal(await status(call(editor, 'pages', { action: 'create', siteId: es, content: { title: 'Ajena', slug: 'ajena', primaryCategory: ptCusco.id } })), 400)
  let parent = Number(cusco.id)
  for (const level of ['nivel-3', 'nivel-4']) parent = Number((await call(editor, 'categories', { action: 'create', siteId: es, content: { title: level, slug: level, parent } })).id)
  assert.equal(await status(call(editor, 'categories', { action: 'create', siteId: es, content: { title: 'nivel-5', slug: 'nivel-5', parent } })), 400)
  // First delivery: moving a category with published pages is refused.
  const cuscoResource = (await payload.db.pool.query("SELECT version_id FROM editorial_resources WHERE collection='categories' AND document_id=$1", [String(cusco.id)])).rows[0]
  assert.equal(await status(call(editor, 'categories', action('edit', { id: String(cusco.id), version: cuscoResource.version_id }, { slug: 'cuzco' }))), 409)
  // Self-approval stays forbidden even when the author also holds the reviewer role.
  const authorReviewer = await makeUser('author-reviewer')
  for (const role of ['editor', 'reviewer'] as const) await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: authorReviewer.id, site: sites[es].id, role } })
  const own = await call(authorReviewer, 'pages', { action: 'create', siteId: es, content: { title: 'Propia', summary: 'Resumen', body: rich('Texto'), slug: 'propia', seo: seo('Propia'), pageKind: 'generic' } })
  await call(authorReviewer, 'pages', action('submit', own))
  await assert.rejects(() => call(authorReviewer, 'pages', action('approve', own)), (error: unknown) => error instanceof APIError && error.status === 403 && /Author cannot review/.test(error.message))
  // Reverse collision: a category may not take a route a page already holds.
  assert.equal(await status(call(editor, 'categories', { action: 'create', siteId: es, content: { title: 'Propia', slug: 'propia' } })), 409)
  // Projected components are bounded by the public contract (introduction + 2 per legacy prose).
  const prose = Array.from({ length: 50 }, (_, at) => ({ blockType: 'prose', heading: 'H' + at, body: rich('x') }))
  assert.equal(await status(call(editor, 'pages', { action: 'create', siteId: es, content: { title: 'Larga', slug: 'larga', sections: prose } })), 400)
  // A browser request carrying another active site cannot write into this one.
  const fields = payload.collections.pages.config.custom?.illapaEditorial?.contentFields
  const foreign = await createLocalReq({ user: editor, req: { headers: new Headers({ cookie: 'illapa-active-site=unified-pt' }) } as never }, payload)
  assert.equal(await status(editorialCommand(foreign, 'pages', fields, { action: 'create', siteId: es, content: { title: 'Cruzada', slug: 'cruzada' } })), 409)
  // Publication checks the effective published tree: a parent renamed only in draft
  // does not hide that the child would take a page's route under the published parent.
  const rutas = await call(editor, 'categories', { action: 'create', siteId: es, content: { title: 'Rutas', slug: 'rutas' } })
  await publish('categories', rutas)
  const holder = await call(editor, 'pages', { action: 'create', siteId: es, content: { title: 'Lima', slug: 'lima', primaryCategory: Number(rutas.id) } })
  assert.equal((await payload.findByID({ collection: 'pages', id: holder.id, draft: true, overrideAccess: true, depth: 0 })).pathname, '/rutas/lima/')
  const rutasNow = (await payload.db.pool.query("SELECT version_id FROM editorial_resources WHERE collection='categories' AND document_id=$1", [rutas.id])).rows[0]
  await call(editor, 'categories', action('edit', { id: rutas.id, version: rutasNow.version_id }, { slug: 'viajes' }))
  const lima = await call(editor, 'categories', { action: 'create', siteId: es, content: { title: 'Lima', slug: 'lima', parent: Number(rutas.id) } })
  await call(editor, 'categories', action('submit', lima)); await call(reviewer, 'categories', action('approve', lima))
  assert.equal(await status(call(publisher, 'categories', action('publish', lima))), 409)
  // An account without a role on the document's site gets the uniform 403, never the active-site 409.
  const ptDoc = await call(editor, 'pages', { action: 'create', siteId: 'unified-pt', content: { title: 'Privada', slug: 'privada' } })
  const esOnly = await createLocalReq({ user: authorReviewer, req: { headers: new Headers({ cookie: 'illapa-active-site=unified-es' }) } as never }, payload)
  assert.equal(await status(editorialCommand(esOnly, 'pages', fields, action('edit', ptDoc, { title: 'Intrusión' }))), 403)
  // A user without membership cannot write into the site.
  assert.equal(await status(call(outsider, 'pages', { action: 'create', siteId: es, content: { title: 'Intrusa', slug: 'intrusa' } })), 403)

  // HU-03 (RF-08, RF-11) · El orden guardado es el que sirve la lectura pública tras publicar.
  // El editor mueve con la misma función que los botones y el arrastre del panel: el primer
  // componente al final y «Enlaces» al segundo lugar; se guarda, se publica y se lee en v2.
  const live = livePages[es]
  const stored = (await payload.findByID({ collection: 'pages', id: live.id, draft: true, overrideAccess: true, depth: 0 }) as unknown as { sections: { blockType: string; instanceId: string }[] }).sections
  assert.deepEqual(stored.map(row => row.blockType), ['faq', 'heading', 'rich-text', 'video', 'list', 'links', 'itinerary', 'table'])
  const moved = moveRow(moveRow(stored, 0, stored.length - 1), 4, 1)
  const expectedOrder = ['heading', 'links', 'rich-text', 'video', 'list', 'itinerary', 'table', 'faq']
  assert.deepEqual(moved.map(row => row.blockType), expectedOrder)
  const reorderedDraft = await call(editor, 'pages', action('edit', live, { sections: moved }))
  // Guardar no publica: la lectura pública sigue con el orden anterior hasta la publicación.
  const beforePublication = await readPublicPageV2(payload, es, published[es])
  assert.deepEqual(beforePublication.components.map(component => component.type), ['rich-text', 'faq', 'heading', 'rich-text', 'video', 'list', 'links', 'itinerary', 'table'])
  await publish('pages', reorderedDraft)
  const afterPublication = await readPublicPageV2(payload, es, published[es])
  assert.deepEqual(afterPublication.components.map(component => component.type), ['rich-text', ...expectedOrder])
  assert.deepEqual(afterPublication.components.slice(1).map(component => component.instance?.id), moved.map(row => row.instanceId), 'cada componente publicado es la misma instancia, en el orden guardado')
  console.log('HU-03: el orden reordenado, guardado y publicado es el de la lectura pública v2')
  console.log('ADR-007 slice: categories, derived routes, components, governed publication, v2 read and v1 freeze passed for en/es/pt')
} finally {
  await payload.destroy()
}
