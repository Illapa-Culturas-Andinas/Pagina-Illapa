import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  frontendIdentityMaxBytes, frontendIdentityPath, isFrontendIdentityV1,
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
