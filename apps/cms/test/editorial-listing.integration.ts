/** Corrección funcional 07-12-2026 (TER-37/38/43) · Listados reales de Páginas
 * y Categorías del espacio editorial (`/api/editorial/workspace?mode=list`)
 * contra el comando editorial y PostgreSQL reales, con el CMS como illapa_app.
 *
 * Comprueba columnas, estado de trabajo frente a publicación vigente, búsqueda,
 * filtros, paginación en servidor, árbol de categorías con dependencias,
 * aislamiento por sitio y sitio activo, denegación sin capacidad y un número de
 * consultas constante (sin N+1). Bases desechables; contenido sintético.
 *
 * HU-01 (RF-04): `publishedUrl` de cada página publicada (web del sitio + ruta
 * base + ruta publicada) en el listado y en el recurso del editor, y el motivo
 * cuando el sitio no tiene web registrada o le falta la ruta base.
 *
 *   DATABASE_URL=<illapa_app>  payload run test/editorial-listing.integration.ts
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { sql } from '@payloadcms/db-postgres'
import { APIError, createLocalReq, getPayload, type PayloadRequest, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { workspace } from '../src/editorial/workspace'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { activeSiteCookie } from '../src/editorial/activeSite'
import { pageListSize, type PageListRow, type TermListRow } from '../src/editorial/listing'
import { attestAuthorityActor } from '../src/operations/identityAttestation'

const database = new URL(process.env.DATABASE_URL ?? '')
assert.equal(database.username, 'illapa_app')
assert.match(database.pathname, /^\/illapa_(disposable_[a-f0-9]{32}|profiles_test)$/, 'disposable database required')

const payload = await getPayload({ config })
const realm = 'list-' + randomUUID().slice(0, 8)
const password = 'disposable-listing-password-' + realm
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
const status = async (promise: Promise<unknown>) => { try { await promise; return 200 } catch (error) { return error instanceof APIError ? error.status : 500 } }
type PageList = { list: { rows: PageListRow[]; total: number; page: number; pageSize: number; totalPages: number; publishedUnavailable: string | null }; categories: { id: string; title: string; parent: string | null }[] }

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
  // HU-01: sin web registrada no hay URL de ninguna página y el listado dice por qué.
  assert.equal(all.list.publishedUnavailable, 'sin-url')
  assert.ok(all.list.rows.every(row => row.publishedUrl === null))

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

  // 6. HU-01 · URL de la página publicada: web del sitio, ruta base y ruta publicada.
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ kind: 'illapa-frontend', version: 1, sites: [{ siteId: es.siteId, basePath: '/es/' }, { siteId: pt.siteId, basePath: '/' }] }))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const web = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
    const record = async (user: TypedUser, siteId: string, id: string) => {
      const req = await createLocalReq({ user, req: { headers: new Headers({ host: '127.0.0.1:3001' }) } as Partial<PayloadRequest>,
        urlSuffix: '/editorial/workspace?' + new URLSearchParams({ siteId, collection: 'pages', id }) }, payload)
      const body = await (await workspace(req)).json() as { publishedUnavailable: string | null; resources: { document_id: string; published_pathname: string | null; published_url: string | null }[] }
      return { publishedUnavailable: body.publishedUnavailable, resource: body.resources.find(row => row.document_id === id)! }
    }
    const closed = await record(editor, es.siteId, later.id)
    assert.deepEqual([closed.publishedUnavailable, closed.resource.published_pathname, closed.resource.published_url], ['sin-url', '/destinos/puno/', null])
    for (const site of [es, pt]) await payload.update({ collection: 'sites', id: site.id, user: admin, overrideAccess: false, depth: 0, data: { frontendUrl: web } })

    // ES se sirve bajo /es/: solo la página publicada tiene URL, aunque su versión de trabajo sea un borrador posterior.
    const listed = await pages({ q: 'puno' })
    assert.equal(listed.list.publishedUnavailable, null)
    assert.deepEqual(listed.list.rows.map(row => [row.title, row.state, row.publishedPathname, row.publishedUrl]), [['Puno', 'draft', '/destinos/puno/', web + '/es/destinos/puno/']])
    const unpublished = (await pages({ estado: 'in-review' })).list
    assert.equal(unpublished.publishedUnavailable, null)
    assert.deepEqual(unpublished.rows.map(row => [row.title, row.publishedPathname, row.publishedUrl]), [['Colca', null, null]], 'sin publicación no hay URL')
    assert.ok((await pages({ estado: 'published' })).list.rows.every(row => row.publishedUrl === web + '/es' + row.publishedPathname))
    // El recurso del editor lleva la misma URL; una página sin publicar, ninguna.
    const openPublished = await record(editor, es.siteId, later.id)
    assert.equal(openPublished.publishedUnavailable, null)
    assert.equal(openPublished.resource.published_url, web + '/es/destinos/puno/')
    assert.equal((await record(editor, es.siteId, draft.id)).resource.published_url, null)
    assert.equal(await status(record(other, es.siteId, later.id)), 403, 'la URL no se sirve a quien no puede leer el sitio')

    // PT se sirve en la raíz de esa misma web: sin prefijo.
    for (const [user, role] of [[reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
      await payload.create({ collection: 'site-memberships', user: admin, overrideAccess: false, data: { user: user.id, site: pt.id, role } })
    }
    const porto = await call(other, 'pages', { action: 'create', siteId: pt.siteId,
      content: { title: 'Porto', slug: 'porto', summary: 'Resumo Porto', body: rich('Corpo Porto'), seo: { title: 'Porto', description: 'Descrição Porto', indexIntent: 'noindex' } } })
    await call(other, 'pages', step('submit', porto)); await call(reviewer, 'pages', step('approve', porto)); await call(publisher, 'pages', step('publish', porto))
    const ptList = (await read(other, { siteId: pt.siteId, collection: 'pages' }) as PageList).list
    assert.equal(ptList.publishedUnavailable, null)
    assert.deepEqual(ptList.rows.map(row => [row.title, row.publishedPathname, row.publishedUrl]).sort(), [['Lisboa', null, null], ['Porto', '/porto/', web + '/porto/']])
    assert.equal((await record(other, pt.siteId, porto.id)).resource.published_url, web + '/porto/')

    // El listado sigue emitiendo las mismas consultas con o sin web registrada.
    assert.equal(await countQueries(() => pages()), manyQueries, 'la URL publicada no añade consultas por página')

    // Un sitio registrado antes de HU-01 tiene URL sin ruta base: sin URL de página y con su propio motivo.
    const id = await payload.db.beginTransaction()
    assert.ok(id != null)
    const db = payload.db.sessions?.[id]?.db as typeof payload.db.drizzle
    await attestAuthorityActor(db, Number(admin.id))
    await db.execute(sql`UPDATE sites SET frontend_base_path = NULL WHERE id = ${es.id}`)
    await payload.db.commitTransaction(id)
    const legacy = (await pages({ q: 'puno' })).list
    assert.equal(legacy.publishedUnavailable, 'sin-ruta-base')
    assert.deepEqual(legacy.rows.map(row => [row.publishedPathname, row.publishedUrl]), [['/destinos/puno/', null]])
    const legacyRecord = await record(editor, es.siteId, later.id)
    assert.deepEqual([legacyRecord.publishedUnavailable, legacyRecord.resource.published_url], ['sin-ruta-base', null])
    // Sin URL (vaciada desde la ficha) vuelve el motivo inicial; el sitio PT conserva la suya.
    await payload.update({ collection: 'sites', id: es.id, user: admin, overrideAccess: false, depth: 0, data: { frontendUrl: null } })
    assert.equal((await pages({ q: 'puno' })).list.publishedUnavailable, 'sin-url')
    assert.equal((await read(other, { siteId: pt.siteId, collection: 'pages', q: 'porto' }) as PageList).list.rows[0].publishedUrl, web + '/porto/')
  } finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
  console.log('HU-01: URL de la página publicada en el listado y en el editor (/ y /es/), sin publicación, sin URL y sin ruta base: correcto')
  console.log('Editorial listings: columns, working and published states, filters, server pagination, category tree, site scope and constant queries verified')
} finally {
  await payload.destroy()
}
