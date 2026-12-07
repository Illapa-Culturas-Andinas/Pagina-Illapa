/** Corrección funcional 07-12-2026 (TER-37/38/43) · Listados reales de Páginas
 * y Categorías del espacio editorial (`/api/editorial/workspace?mode=list`)
 * contra el comando editorial y PostgreSQL reales, con el CMS como illapa_app.
 *
 * Comprueba columnas, estado de trabajo frente a publicación vigente, búsqueda,
 * filtros, paginación en servidor, árbol de categorías con dependencias,
 * aislamiento por sitio y sitio activo, denegación sin capacidad y un número de
 * consultas constante (sin N+1). Bases desechables; contenido sintético.
 *
 *   DATABASE_URL=<illapa_app>  payload run test/editorial-listing.integration.ts
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { APIError, createLocalReq, getPayload, type PayloadRequest, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { workspace } from '../src/editorial/workspace'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { activeSiteCookie } from '../src/editorial/activeSite'
import { pageListSize, type PageListRow, type TermListRow } from '../src/editorial/listing'

const database = new URL(process.env.DATABASE_URL ?? '')
assert.equal(database.username, 'illapa_app')
assert.match(database.pathname, /^\/illapa_(disposable_[a-f0-9]{32}|profiles_test)$/, 'disposable database required')

const payload = await getPayload({ config })
const realm = 'list-' + randomUUID().slice(0, 8)
const password = 'disposable-listing-password-' + realm
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
const status = async (promise: Promise<unknown>) => { try { await promise; return 200 } catch (error) { return error instanceof APIError ? error.status : 500 } }
type PageList = { list: { rows: PageListRow[]; total: number; page: number; pageSize: number; totalPages: number }; categories: { id: string; title: string; parent: string | null }[] }

try {
  assert.equal((await payload.db.pool.query('SELECT current_user AS u')).rows[0].u, 'illapa_app')
  const existing = (await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
  const admin = { ...(existing ?? await provisionAdministrator(payload, `${realm}-admin@example.test`, password)), collection: 'users' as const }
  const person = async (name: string) => ({ ...await payload.create({ collection: 'users', user: admin, overrideAccess: false,
    data: { email: `${realm}-${name}@example.test`, password, role: 'member' } }), collection: 'users' as const })
  const [editor, reviewer, publisher, other, outsider] = [await person('editor'), await person('reviewer'), await person('publisher'), await person('other'), await person('outsider')]
  const es = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId: `${realm}-es`, name: 'Listado ES', primaryLocale: 'es', market: 'global', status: 'active' } })
  const pt = await payload.create({ collection: 'sites', user: admin, overrideAccess: false, data: { siteId: `${realm}-pt`, name: 'Listado PT', primaryLocale: 'pt', market: 'global', status: 'active' } })
  for (const [user, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
    await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: es.id, role } })
  }
  await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: other.id, site: pt.id, role: 'editor' } })

  const call = async (user: TypedUser, slug: 'pages' | 'categories' | 'tags', input: object) =>
    editorialCommand(await createLocalReq({ user }, payload), slug, payload.collections[slug].config.custom?.illapaEditorial.contentFields, input) as Promise<{ id: string; version: string; state: string }>
  const step = (name: string, doc: { id: string; version: string }, content?: object) => ({ action: name, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
  const publish = async (slug: 'pages' | 'categories', doc: { id: string; version: string }) => {
    await call(editor, slug, step('submit', doc)); await call(reviewer, slug, step('approve', doc)); return call(publisher, slug, step('publish', doc))
  }
  const page = (title: string, slug: string, extra: object = {}) => call(editor, 'pages', { action: 'create', siteId: es.siteId,
    content: { title, slug, summary: 'Resumen ' + title, body: rich('Cuerpo ' + title), seo: { title, description: 'Descripción ' + title, indexIntent: 'noindex' }, ...extra } })
  const read = async (user: TypedUser, query: Record<string, string>, cookie?: string) => {
    const headers = new Headers({ host: '127.0.0.1:3001' })
    if (cookie) headers.set('cookie', cookie)
    const req = await createLocalReq({ user, req: { headers } as Partial<PayloadRequest>, urlSuffix: '/editorial/workspace?' + new URLSearchParams({ mode: 'list', ...query }) }, payload)
    return (await workspace(req)).json()
  }
  const pages = (query: Record<string, string> = {}, user: TypedUser = editor) => read(user, { siteId: es.siteId, collection: 'pages', ...query }) as Promise<PageList>

  // Fixture: a category tree, then pages in every relevant state.
  const root = await call(editor, 'categories', { action: 'create', siteId: es.siteId, content: { title: 'Destinos', slug: 'destinos' } })
  await publish('categories', root)
  const child = await call(editor, 'categories', { action: 'create', siteId: es.siteId, content: { title: 'Sur', slug: 'sur', parent: Number(root.id), sortOrder: 2 } })
  const draft = await page('Arequipa', 'arequipa', { primaryCategory: Number(root.id) })
  const review = await page('Colca', 'colca')
  await call(editor, 'pages', step('submit', review))
  let published = await page('Puno', 'puno', { primaryCategory: Number(root.id) })
  published = await publish('pages', published)
  // A published page with a later working draft.
  const later = await call(editor, 'pages', step('edit', published, { summary: 'Resumen posterior a la publicación' }))
  const ptPage = await call(other, 'pages', { action: 'create', siteId: pt.siteId, content: { title: 'Lisboa', slug: 'lisboa' } })

  // 1. Columns and the difference between working and published state.
  const all = await pages()
  assert.equal(all.list.total, 3)
  assert.deepEqual(all.list.rows.map(row => row.title), ['Puno', 'Colca', 'Arequipa'], 'most recently modified first')
  const puno = all.list.rows.find(row => row.id === later.id)!
  assert.equal(puno.state, 'draft', 'the working version is a later draft')
  assert.equal(puno.publishedPathname, '/destinos/puno/', 'while a published version keeps its route')
  assert.equal(puno.pathname, '/destinos/puno/')
  assert.deepEqual(puno.category, { id: root.id, title: 'Destinos' })
  assert.equal(puno.template, null, 'a free page has no linked template')
  assert.equal(puno.pageKind, 'generic')
  assert.ok(!Number.isNaN(Date.parse(puno.updatedAt)))
  assert.equal(all.list.rows.find(row => row.id === review.id)!.state, 'in-review')
  assert.ok(!all.list.rows.some(row => row.id === ptPage.id), 'pages of another site are never listed')
  assert.deepEqual(all.categories.map(category => category.title).sort(), ['Destinos', 'Sur'])

  // 2. State filters, search, category and modality filters.
  assert.deepEqual((await pages({ estado: 'draft' })).list.rows.map(row => row.title), ['Puno', 'Arequipa'])
  assert.deepEqual((await pages({ estado: 'in-review' })).list.rows.map(row => row.title), ['Colca'])
  assert.deepEqual((await pages({ estado: 'published' })).list.rows.map(row => row.title), ['Puno'], 'published with a later draft is listed as published')
  assert.deepEqual((await pages({ q: 'colc' })).list.rows.map(row => row.title), ['Colca'], 'search by title')
  assert.deepEqual((await pages({ q: '/destinos/p' })).list.rows.map(row => row.title), ['Puno'], 'search by route')
  assert.equal((await pages({ q: '%' })).list.total, 0, 'LIKE wildcards are literal')
  assert.deepEqual((await pages({ categoria: root.id })).list.rows.map(row => row.title).sort(), ['Arequipa', 'Puno'])
  assert.equal((await pages({ modalidad: 'plantilla' })).list.total, 0)
  assert.equal((await pages({ modalidad: 'libre' })).list.total, 3)
  assert.equal((await pages({ estado: 'nada', categoria: 'x' })).list.total, 3, 'invalid filters are ignored, never interpolated')

  // 3. Real server pagination with a constant number of queries (no N+1).
  const countQueries = async (run: () => Promise<unknown>) => {
    const pool = payload.db.pool as unknown as { query: (...args: unknown[]) => unknown }
    const original = pool.query
    let count = 0
    pool.query = function (...args: unknown[]) { count++; return original.apply(this, args) }
    try { await run() } finally { pool.query = original }
    return count
  }
  const fewQueries = await countQueries(() => pages())
  for (let at = 0; at < pageListSize; at++) await page(`Página ${String(at).padStart(2, '0')}`, `pagina-${at}`)
  const manyQueries = await countQueries(() => pages())
  assert.equal(manyQueries, fewQueries, `the listing issues the same queries for 3 or ${pageListSize + 3} pages`)
  const first = await pages(), second = await pages({ pagina: '2' })
  assert.equal(first.list.total, pageListSize + 3)
  assert.equal(first.list.totalPages, 2)
  assert.equal(first.list.rows.length, pageListSize)
  assert.equal(second.list.rows.length, 3)
  assert.equal(new Set([...first.list.rows, ...second.list.rows].map(row => row.id)).size, pageListSize + 3, 'pages do not overlap')
  const pastLast = await pages({ pagina: '3' })
  assert.deepEqual(pastLast.list.rows, [])
  assert.equal(pastLast.list.total, first.list.total)
  assert.equal(pastLast.list.totalPages, 2)

  // 4. Categories: working tree with parents, order, publication and dependencies.
  const terms = (await read(editor, { siteId: es.siteId, collection: 'categories' })) as { terms: { rows: TermListRow[]; truncated: boolean } }
  assert.equal(terms.terms.truncated, false)
  const rootRow = terms.terms.rows.find(row => row.id === root.id)!, childRow = terms.terms.rows.find(row => row.id === child.id)!
  assert.equal(rootRow.parent, null)
  assert.equal(rootRow.published, true)
  assert.equal(rootRow.pages, 2, 'two pages use Destinos as primary category')
  assert.equal(childRow.parent, root.id)
  assert.equal(childRow.published, false)
  assert.equal(childRow.state, 'draft')
  assert.equal(childRow.sortOrder, 2)
  const searched = await read(editor, { siteId: es.siteId, collection: 'categories', q: childRow.slug! }) as { terms: { rows: TermListRow[] } }
  assert.deepEqual(new Set(searched.terms.rows.map(row => row.id)), new Set([root.id, child.id]), 'taxonomy search preserves ancestor categories')
  assert.deepEqual((await read(editor, { siteId: es.siteId, collection: 'tags' }) as { terms: { rows: unknown[] } }).terms.rows, [])

  // 5. Authorization and site scope: never wider than the membership.
  assert.equal(await status(pages({}, other)), 403, 'an editor of another site cannot list this site')
  assert.equal(await status(pages({}, outsider)), 403, 'an account without membership cannot list')
  assert.equal(await status(read(editor, { siteId: es.siteId, collection: 'pages' }, `${activeSiteCookie}=${pt.siteId}`)), 409, 'the active site preference narrows the listing')
  assert.equal((await read(editor, { siteId: es.siteId, collection: 'pages' }, `${activeSiteCookie}=${es.siteId}`) as PageList).list.total, pageListSize + 3)
  assert.equal(await status(read(editor, { siteId: es.siteId, collection: 'site-settings' })), 400, 'no listing for other models')
  assert.ok(draft.id)
  console.log('Editorial listings: columns, working and published states, filters, server pagination, category tree, site scope and constant queries verified')
} finally {
  await payload.destroy()
}
