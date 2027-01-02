// Navegación del panel: qué entradas ve cada cuenta, cuál está activa y a qué lista lleva cada filtro.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeItem, buildMenu } from '../src/admin/nav/menu.ts'
import { categoriesValue, filterValue, newPageUrl, pagesUrl } from '../src/admin/shared/listFilter.ts'
import { messagesFor } from '../src/admin/shared/messages.ts'
import { templateFromQuery } from '../src/collections/pages/compose.ts'

const entity = slug => ({ slug, label: slug })
const content = ['pages', 'categories', 'templates', 'media', 'redirects', 'sites'].map(entity)
const menu = options =>
  buildMenu({
    text: messagesFor('es'),
    isAdmin: true,
    site: 2,
    templates: [
      { id: 7, key: 'tour' },
      { id: 9, key: 'blog' },
    ],
    categories: [],
    collections: [...content, entity('areas'), entity('users')],
    globals: [entity('settings')],
    ...options,
  })
const ids = groups => groups.flatMap(group => group.items.map(item => item.id))
const params = url => new URLSearchParams(url.split('?')[1] ?? '')

test('menú: el editor no ve lo que es del administrador', () => {
  const admin = ids(menu())
  for (const id of ['inquiries', 'claims', 'sites', 'areas', 'users', 'keys', 'global-settings'])
    assert.ok(admin.includes(id), id)
  const editor = menu({ isAdmin: false, collections: content, globals: [] })
  assert.deepEqual(ids(editor), [
    'home',
    'pages-tour',
    'pages-blog',
    'pages',
    'categories',
    'media',
    'site-settings',
    'templates',
    'redirects',
  ])
  assert.ok(editor.every(group => group.items.length))

  const lead = menu({ isAdmin: false, collections: [...content, entity('users')], globals: [] })
  assert.deepEqual(ids(lead), [...ids(editor), 'users'], 'un jefe de área ve además a su equipo')
  assert.equal(lead.at(-1).items[0].label, 'Mi equipo')
})

test('menú: solo enlaza lo que existe y nada visible queda sin entrada', () => {
  assert.ok(!ids(menu({ templates: [] })).some(id => id.startsWith('pages-')))
  assert.ok(!ids(menu({ site: null })).includes('site-settings'), 'sin sitio activo no hay un menú que editar')
  assert.ok(ids(menu({ isAdmin: false, site: null })).includes('sites'), 'el editor sin sitio activo ve la lista')
  assert.ok(ids(menu({ collections: [...content, entity('nueva')] })).includes('nueva'))
})

test('menú: se marca la entrada más concreta', () => {
  const groups = menu()
  const at = (path, url = '') => activeItem(groups, path, params(url))
  assert.equal(at('/admin'), 'home')
  assert.equal(at('/admin/collections/pages'), 'pages')
  assert.equal(at('/admin/collections/pages', pagesUrl({ template: 7 })), 'pages-tour')
  assert.equal(at('/admin/collections/pages', pagesUrl({ template: 7, status: 'draft' })), 'pages-tour')
  assert.equal(at('/admin/collections/pages', pagesUrl({ template: 99 })), 'pages')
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

test('menú: Guías y artículos suma las páginas de sus secciones, y el filtro se conserva', () => {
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
  const groups = menu({ categories, templates })
  const href = id => groups.flatMap(group => group.items).find(item => item.id === id).href
  assert.equal(href('pages-tour'), pagesUrl({ template: 7 }), 'los tours ya tienen su plantilla')
  assert.deepEqual(categoriesValue(params(href('pages-destination'))), ['5'])
  assert.deepEqual(categoriesValue(params(href('pages-blog'))), ['3', '4'])
  const drafts = params(pagesUrl({ template: 9, categories: [3, 4], status: 'draft' }))
  assert.deepEqual(
    [...drafts],
    [
      ['where[and][0][or][0][template][equals]', '9'],
      ['where[and][0][or][1][category][in]', '3,4'],
      ['where[and][1][_status][equals]', 'draft'],
    ],
  )
  assert.equal(activeItem(groups, '/admin/collections/pages', drafts), 'pages-blog')
  assert.deepEqual(categoriesValue(params(pagesUrl({ template: 7 }))), [])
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
