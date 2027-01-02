// Navegación del panel: qué entradas ve cada cuenta, cuál está activa y a qué lista lleva cada filtro.
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { test } from 'node:test'
import { activeItem, buildMenu } from '../src/admin/nav/menu.ts'
import { pageChecks } from '../src/admin/pages/checks.ts'
import {
  categoriesValue,
  filterValue,
  newPageUrl,
  onlyCategoryValue,
  pagesUrl,
} from '../src/admin/shared/listFilter.ts'
import { messagesFor } from '../src/admin/shared/messages.ts'
import { typeFilters } from '../src/admin/shared/pageTypes.ts'
import { apiAccess } from '../src/shared/access.ts'
import {
  revokeKeysOnAreaChange,
  revokeKeysOnUserChange,
  revokeKeysOnUserDelete,
  revokeLostKeys,
} from '../src/shared/apiKeys.ts'
import { platformToken } from '../src/shared/platform.ts'
import { templateFromQuery } from '../src/collections/pages/compose.ts'

const entity = slug => ({ slug, label: slug })
const content = ['pages', 'categories', 'templates', 'media', 'redirects', 'sites'].map(entity)
const menu = options =>
  buildMenu({
    text: messagesFor('es'),
    isAdmin: true,
    usesApi: true,
    site: 2,
    collections: [...content, entity('areas'), entity('users')],
    globals: [entity('settings')],
    ...options,
  })
const ids = groups => groups.flatMap(group => group.items.map(item => item.id))
const params = url => new URLSearchParams(url.split('?')[1] ?? '')

test('menú: el editor no ve lo que es del administrador', () => {
  const admin = ids(menu())
  for (const id of ['inquiries', 'claims', 'sites', 'areas', 'users', 'keys', 'uses', 'global-settings'])
    assert.ok(admin.includes(id), id)
  const editor = menu({ isAdmin: false, usesApi: false, collections: content, globals: [] })
  assert.deepEqual(ids(editor), [
    'home',
    'results',
    'pages',
    'improve',
    'categories',
    'media',
    'site-settings',
    'templates',
    'redirects',
  ])
  assert.ok(editor.every(group => group.items.length))
  assert.ok(!ids(menu({ site: null })).includes('results'), 'los resultados son de un sitio')

  const lead = menu({ isAdmin: false, usesApi: false, collections: [...content, entity('users')], globals: [] })
  assert.deepEqual(ids(lead), [...ids(editor), 'users'], 'un jefe de área ve además a su equipo')
  assert.equal(lead.at(-1).items[0].label, 'Mi equipo')
})

test('claves de la API: el administrador gestiona todas y un programador, las suyas', () => {
  assert.equal(apiAccess({ role: 'admin' }), 'all')
  assert.equal(apiAccess({ role: 'editor', area: { usesApi: true } }), 'own')
  for (const nobody of [
    null,
    { role: 'editor' },
    { role: 'editor', area: 3 },
    { role: 'lead', area: { usesApi: null } },
  ])
    assert.equal(apiAccess(nobody), null)
  const developer = ids(menu({ isAdmin: false, usesApi: true, collections: content, globals: [] }))
  assert.ok(developer.includes('keys') && developer.includes('uses') && !developer.includes('inquiries'))

  process.env.PLATFORM_TOKEN_SECRET = 't'.repeat(40)
  const claims = user => {
    const { role, api, name } = JSON.parse(Buffer.from(platformToken({ id: 5, ...user }).split('.')[1], 'base64url'))
    return { role, api, name }
  }
  const area = { usesApi: true }
  assert.deepEqual(claims({ role: 'editor', name: 'Ana', area }), { role: 'editor', api: 'own', name: 'Ana' })
  assert.deepEqual(claims({ role: 'editor', name: 'Ana' }), { role: 'editor', api: undefined, name: undefined })
  assert.equal(claims({ role: 'admin', area }).api, undefined)
})

test('claves de la API: quien deja de programar pierde las suyas', async t => {
  process.env.PLATFORM_TOKEN_SECRET = 't'.repeat(40)
  process.env.PLATFORM_API_URL = 'http://api.test'
  const asked = []
  t.mock.method(globalThis, 'fetch', async request => {
    asked.push(`${request.method} ${new URL(request.url).pathname}`)
    // La primera vez la API no responde bien: se reintenta.
    return new Response(null, { status: asked.length === 1 ? 503 : 204 })
  })
  const people = { 1: { role: 'editor', area: { usesApi: true } }, 2: { role: 'editor', area: { usesApi: false } } }
  const failures = []
  const payload = {
    findByID: async ({ id }) => people[id] ?? null,
    find: async () => ({ docs: [{ id: 6 }] }),
    logger: { error: said => failures.push(said) },
  }
  await revokeLostKeys(payload, [1, 2, 3])
  assert.deepEqual(asked, ['DELETE /v1/keys/of/2', 'DELETE /v1/keys/of/2', 'DELETE /v1/keys/of/3'])

  // Solo se revisa la cuenta que cambió de área o de rol, o que se eliminó.
  asked.length = 1
  const saved = (doc, previousDoc) =>
    revokeKeysOnUserChange({ doc, previousDoc, operation: 'update', req: { payload } })
  saved({ id: 2, role: 'editor', area: { id: 7 } }, { id: 2, role: 'editor', area: 7 })
  saved({ id: 4, role: 'editor', area: 8 }, { id: 4, role: 'editor', area: 7 })
  revokeKeysOnUserDelete({ id: 5, req: { payload } })
  const area = (now, before) =>
    revokeKeysOnAreaChange({ doc: { id: 9, usesApi: now }, previousDoc: { usesApi: before }, req: { payload } })
  await area(true, true)
  await area(true, false)
  await area(false, true)
  await new Promise(resolve => setTimeout(resolve, 600))
  assert.deepEqual(
    asked.slice(1).sort(),
    [4, 5, 6].map(id => `DELETE /v1/keys/of/${id}`),
  )
  assert.deepEqual(failures, [])
})

test('uso de la API: cada aviso dice cuántas veces, en los tres idiomas', () => {
  const kinds = ['guessing', 'ended_in_use', 'denied', 'limited', 'bulk_leads', 'many_origins']
  for (const language of ['es', 'en', 'pt']) {
    const { signalKinds } = messagesFor(language)
    assert.deepEqual(Object.keys(signalKinds), kinds)
    for (const kind of kinds) assert.match(signalKinds[kind](37), /\b37\b/)
  }
})

test('menú: solo enlaza lo que existe y nada visible queda sin entrada', () => {
  assert.ok(!ids(menu({ site: null })).includes('site-settings'), 'sin sitio activo no hay un menú que editar')
  assert.ok(ids(menu({ isAdmin: false, site: null })).includes('sites'), 'el editor sin sitio activo ve la lista')
  assert.ok(ids(menu({ collections: [...content, entity('nueva')] })).includes('nueva'))
})

test('menú: se marca la entrada más concreta', () => {
  const groups = menu()
  const at = path => activeItem(groups, path)
  assert.equal(at('/admin'), 'home')
  assert.equal(at('/admin/collections/pages'), 'pages')
  assert.equal(at('/admin/collections/pages/15'), 'pages')
  assert.equal(at('/admin/collections/sites/2'), 'site-settings')
  assert.equal(at('/admin/collections/sites/3'), 'sites')
  assert.equal(at('/admin/account'), null)
})

test('filtros de la lista de páginas: se leen igual que se escriben, y también los de Payload', () => {
  const both = params(pagesUrl({ template: 7, status: 'draft', review: true }))
  assert.equal(filterValue(both, 'template'), '7')
  assert.equal(filterValue(both, '_status'), 'draft')
  assert.equal(filterValue(both, 'reviewRequested'), 'true')
  assert.equal(filterValue(params('?where[or][0][and][0][template][equals]=7'), 'template'), '7')
  assert.equal(filterValue(params('?limit=10'), 'template'), null)
  assert.equal(pagesUrl(), '/admin/collections/pages')
})

test('Páginas: cada tipo suma las páginas de sus secciones, y el filtro se conserva', () => {
  const categories = [
    { id: 3, path: '/blog/' },
    { id: 4, path: '/blog/trekking/' },
    { id: 5, path: '/atractivos/cusco/' },
    { id: 6, path: '/tours/blog/' },
    { id: 8, path: null },
  ]
  const templates = [
    { id: 7, key: 'tour' },
    { id: 8, key: 'destination' },
    { id: 9, key: 'blog' },
  ]
  const [tour, destination, blog] = typeFilters(templates, categories)
  assert.deepEqual(tour, { key: 'tour', template: 7, categories: [] }, 'los tours ya tienen su plantilla')
  assert.deepEqual(destination.categories, [5])
  assert.deepEqual(categoriesValue(params(pagesUrl(blog))), ['3', '4'])
  assert.deepEqual(typeFilters([{ id: 7, key: 'tour' }], []).length, 1, 'sin plantilla no hay filtro')
  const drafts = params(pagesUrl({ template: 9, categories: [3, 4], status: 'draft' }))
  assert.deepEqual(
    [...drafts],
    [
      ['where[and][0][or][0][template][equals]', '9'],
      ['where[and][0][or][1][category][in]', '3,4'],
      ['where[and][1][_status][equals]', 'draft'],
    ],
  )
  assert.deepEqual(categoriesValue(params(pagesUrl({ template: 7 }))), [])
  const inside = params(pagesUrl({ ...blog, category: [4] }))
  assert.deepEqual(onlyCategoryValue(inside), ['4'], 'tipo y categoría se combinan')
  assert.deepEqual(categoriesValue(inside), ['3', '4'])
})

test('antes de publicar: lo que ayuda a los buscadores se mide como ellos lo leen', () => {
  const done = list => list.filter(([, ok]) => ok).map(([name]) => name)
  const empty = pageChecks({})
  assert.deepEqual([...done(empty.main), ...done(empty.search)], [])
  const form = {
    title: { value: 'Camino Inca a Machu Picchu' },
    excerpt: { value: 'x'.repeat(100) },
    components: { rows: [{ blockType: 'hero' }, { blockType: 'faq' }] },
    'components.1.items': { rows: [{}] },
    'byline.author': { value: 'Ana' },
  }
  assert.deepEqual(done(pageChecks(form).main), ['title', 'excerpt'])
  assert.deepEqual(done(pageChecks(form).search), ['titleLength', 'descriptionLength', 'faq', 'author'])
  const long = { ...form, 'seo.title': { value: 'x'.repeat(61) }, 'seo.description': { value: 'corta' } }
  assert.deepEqual(done(pageChecks(long).search), ['faq', 'author'])
  const keyword = { ...form, 'seo.keyword': { value: 'camino inca' } }
  assert.ok(done(pageChecks(keyword).search).includes('keyword'))
  assert.ok(!done(pageChecks(keyword).search).includes('keywordUsed'), 'falta en la descripción')
  const used = { ...keyword, 'seo.description': { value: `El Camino Ínca, ${'x'.repeat(80)}` } }
  assert.ok(done(pageChecks(used).search).includes('keywordUsed'))
  assert.ok(!done(pageChecks({ ...form, 'components.1.hidden': { value: true } }).search).includes('faq'))
  assert.equal(pageChecks({ 'seo.noindex': { value: true } }).hidden, true)
})

test('«Nuevo tour» crea la página con su plantilla; una clave desconocida no rompe nada', async () => {
  assert.equal(newPageUrl('tour'), '/admin/collections/pages/create?template=tour')
  assert.equal(newPageUrl(), '/admin/collections/pages/create')
  const request = query => ({
    query,
    payload: { find: async ({ where }) => ({ docs: where.key.equals === 'tour' ? [{ id: 7 }] : [] }) },
  })
  assert.equal(await templateFromQuery(request({ template: 'tour' })), 7)
  assert.equal(await templateFromQuery(request({ template: 'otra' })), undefined)
  assert.equal(await templateFromQuery(request({ template: { equals: 'tour' } })), undefined)
  assert.equal(await templateFromQuery(request({})), undefined)
})
