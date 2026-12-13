import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  frontendIdentityMaxBytes, frontendIdentityPath, frontendPagePath, isFrontendBasePath, isFrontendIdentityV1,
} from '../../../packages/contracts/frontend-identity-v1.ts'

const valid = () => ({ kind: 'illapa-frontend', version: 1, sites: [
  { siteId: 'illapa-en', basePath: '/' }, { siteId: 'illapa-es', basePath: '/es/' }, { siteId: 'illapa-pt', basePath: '/pt/' },
] })

test('HU-00: la identidad del frontend lista sus sitios y la ruta base de cada uno', () => {
  assert.equal(frontendIdentityPath, '/api/identity/')
  assert.ok(frontendIdentityMaxBytes >= 1024)
  assert.equal(isFrontendIdentityV1(valid()), true)
  assert.equal(isFrontendIdentityV1({ ...valid(), sites: [{ siteId: 'illapa-es', basePath: '/es/' }] }), true)
  assert.equal(isFrontendIdentityV1({ ...valid(), sites: [{ siteId: 'peru-b2b', basePath: '/mercados/peru/' }] }), true)
})

test('HU-00: se rechazan otro tipo, otra versión y campos desconocidos', () => {
  for (const value of [null, undefined, 'illapa-frontend', [], valid().sites,
    { ...valid(), kind: 'otro-frontend' }, { ...valid(), version: 2 }, { ...valid(), version: '1' },
    { ...valid(), extra: true }, { kind: 'illapa-frontend', version: 1 },
    { ...valid(), sites: {} }, { ...valid(), sites: [] }, { ...valid(), sites: [null] },
    { ...valid(), sites: [{ siteId: 'illapa-es', basePath: '/es/', locale: 'es' }] },
    { ...valid(), sites: [{ siteId: 'illapa-es' }] },
  ]) assert.equal(isFrontendIdentityV1(value), false, JSON.stringify(value))
})

test('HU-00: se rechazan identificadores y rutas base mal formados o repetidos', () => {
  const withSite = site => ({ ...valid(), sites: [site] })
  for (const siteId of ['', 'Illapa-ES', 'illapa_es', 'a--b', 1, 'a'.repeat(65)]) {
    assert.equal(isFrontendIdentityV1(withSite({ siteId, basePath: '/' })), false, String(siteId))
  }
  for (const basePath of ['', 'es', '/es', 'es/', '//', '/es//', '/ES/', '/es/?a=1', '/../', 'https://example.test/', 3, '/' + 'a'.repeat(240) + '/']) {
    assert.equal(isFrontendIdentityV1(withSite({ siteId: 'illapa-es', basePath })), false, String(basePath))
  }
  assert.equal(isFrontendIdentityV1({ ...valid(), sites: [...valid().sites, { siteId: 'illapa-es', basePath: '/otra/' }] }), false)
  assert.equal(isFrontendIdentityV1({ ...valid(), sites: Array.from({ length: 65 }, (_, index) => ({ siteId: 'sitio-' + index, basePath: '/' })) }), false)
})

test('HU-01: la ruta pública de una página es la ruta base del sitio más la ruta de la página', () => {
  assert.equal(frontendPagePath('/', '/'), '/')
  assert.equal(frontendPagePath('/es/', '/'), '/es/')
  assert.equal(frontendPagePath('/', '/tours/cusco/'), '/tours/cusco/')
  assert.equal(frontendPagePath('/es/', '/destinos/puno/'), '/es/destinos/puno/')
  assert.equal(frontendPagePath('/mercados/peru/', '/destinos/puno/'), '/mercados/peru/destinos/puno/')
  assert.equal(frontendPagePath('/es/', '/es/'), '/es/es/')
})

test('HU-01: sin página en rutas reservadas, mal formadas o que cuelgan de la ruta base de otro sitio', () => {
  for (const basePath of ['/', '/es/']) {
    for (const pathname of ['/admin/', '/api/identity/', '/qa/es/', '/preview/illapa-es/', '/public/v2/', '/_next/static/', '/_vercel/x/', '/robots.txt/',
      '/sitemap.xml/', '/sitemap-0.xml/', '/sitemaps/', '/favicon.ico/']) assert.equal(frontendPagePath(basePath, pathname), null, basePath + pathname)
    for (const pathname of ['', 'tours/', '/tours', '/Tours/', '//', '/a//b/', '/a/?b=1', '/../', 7, null, undefined, '/' + 'a'.repeat(300) + '/']) {
      assert.equal(frontendPagePath(basePath, pathname), null, basePath + String(pathname))
    }
  }
  for (const basePath of ['', 'es', '/es', '/ES/', '//', '/es/?a=1', 'https://example.test/', null, undefined, 3]) {
    assert.equal(isFrontendBasePath(basePath), false, String(basePath))
    assert.equal(frontendPagePath(basePath, '/tours/'), null, String(basePath))
  }
  for (const basePath of ['/', '/es/', '/mercados/peru/']) assert.equal(isFrontendBasePath(basePath), true)
  // El mismo frontend sirve otros sitios bajo `/es/` y `/pt/`: el de la raíz no llega a esas rutas.
  const others = ['/es/', '/pt/']
  for (const pathname of ['/es/', '/pt/', '/es/destinos/', '/pt/destinos/puno/']) assert.equal(frontendPagePath('/', pathname, others), null, pathname)
  assert.equal(frontendPagePath('/', '/espana/', others), '/espana/')
  assert.equal(frontendPagePath('/', '/tours/es/', others), '/tours/es/')
  // Un sitio no queda tapado por su propia ruta base ni por las que no cuelgan de ella.
  assert.equal(frontendPagePath('/es/', '/pt/lisboa/', ['/', '/es/', '/pt/']), '/es/pt/lisboa/')
  assert.equal(frontendPagePath('/es/', '/b2b/x/', ['/es/b2b/']), null)
})
