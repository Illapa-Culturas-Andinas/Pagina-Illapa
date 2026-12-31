// Navegación del panel: qué entradas ve cada cuenta, cuál está activa y a qué lista lleva cada filtro.
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { test } from 'node:test'
import { activeItem, buildMenu } from '../src/admin/nav/menu.ts'
import { filterValue, newPageUrl, pagesUrl } from '../src/admin/shared/listFilter.ts'
import { messagesFor } from '../src/admin/shared/messages.ts'
import { apiAccess } from '../src/shared/access.ts'
import { revokeKeysOnUserChange, revokeKeysOnUserDelete, revokeLostKeys } from '../src/shared/apiKeys.ts'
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
    templates: [
      { id: 7, key: 'tour' },
      { id: 9, key: 'blog' },
    ],
    collections: [...content, entity('users')],
    globals: [entity('settings')],
    ...options,
  })
const ids = groups => groups.flatMap(group => group.items.map(item => item.id))
const params = url => new URLSearchParams(url.split('?')[1] ?? '')

test('menú: el editor no ve lo que es del administrador', () => {
  const admin = ids(menu())
  for (const id of ['inquiries', 'claims', 'sites', 'users', 'keys', 'uses', 'global-settings'])
    assert.ok(admin.includes(id), id)
  const editor = menu({ isAdmin: false, usesApi: false, collections: content, globals: [] })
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
  const payload = { findByID: async ({ id }) => people[id] ?? null, logger: { error: said => failures.push(said) } }
  await revokeLostKeys(payload, [1, 2, 3])
  assert.deepEqual(asked, ['DELETE /v1/keys/of/2', 'DELETE /v1/keys/of/2', 'DELETE /v1/keys/of/3'])

  // Solo se revisa la cuenta que cambió de área o de rol, o que se eliminó.
  asked.length = 1
  const saved = (doc, previousDoc) =>
    revokeKeysOnUserChange({ doc, previousDoc, operation: 'update', req: { payload } })
  saved({ id: 2, role: 'editor', area: { id: 7 } }, { id: 2, role: 'editor', area: 7 })
  saved({ id: 4, role: 'editor', area: 8 }, { id: 4, role: 'editor', area: 7 })
  revokeKeysOnUserDelete({ id: 5, req: { payload } })
  await new Promise(resolve => setTimeout(resolve, 600))
  assert.deepEqual(asked.slice(1).sort(), ['DELETE /v1/keys/of/4', 'DELETE /v1/keys/of/5'])
  assert.deepEqual(failures, [])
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
