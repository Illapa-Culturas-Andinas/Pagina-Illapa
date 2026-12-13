import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { isFrontendIdentityV1 } from '../../../packages/contracts/frontend-identity-v1.ts'
import { frontendIdentity } from '../src/sites/frontend-identity.ts'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const markets = [
  { id: 'illapa-en', locale: 'en', legacyPrefix: '/', homeVariant: 'editorial' },
  { id: 'illapa-es', locale: 'es', legacyPrefix: '/es/', homeVariant: 'standard' },
  { id: 'illapa-pt', locale: 'pt', legacyPrefix: '/pt/', homeVariant: 'standard' },
]

test('HU-00: la identidad declara cada sitio con su ruta base y cumple el contrato', () => {
  const identity = frontendIdentity(markets)
  assert.deepEqual(identity, { kind: 'illapa-frontend', version: 1, sites: [
    { siteId: 'illapa-en', basePath: '/' }, { siteId: 'illapa-es', basePath: '/es/' }, { siteId: 'illapa-pt', basePath: '/pt/' },
  ] })
  assert.equal(isFrontendIdentityV1(identity), true)
  assert.equal(isFrontendIdentityV1(JSON.parse(JSON.stringify(identity))), true)
})

test('HU-00: un registro que no cumple el contrato no se publica', () => {
  assert.throws(() => frontendIdentity([]))
  assert.throws(() => frontendIdentity([{ id: 'illapa-es', legacyPrefix: 'es' }]))
  assert.throws(() => frontendIdentity([{ id: 'illapa-es', legacyPrefix: '/es/' }, { id: 'illapa-es', legacyPrefix: '/' }]))
})

test('HU-00: el registro real declara los tres sitios actuales', () => {
  for (const [language, id, prefix] of [['english', 'illapa-en', '/'], ['spanish', 'illapa-es', '/es/'], ['portuguese', 'illapa-pt', '/pt/']]) {
    const source = readFileSync(join(root, 'src/sites', language, 'site.ts'), 'utf8')
    assert.ok(source.includes(`id: '${id}'`) && source.includes(`legacyPrefix: '${prefix}'`), id)
    assert.equal(isFrontendIdentityV1(frontendIdentity([{ id, legacyPrefix: prefix }])), true)
  }
})

test('HU-00: la ruta pública se genera desde el registro de sitios y no se almacena en caché', () => {
  const route = readFileSync(join(root, 'src/app/api/identity/route.ts'), 'utf8')
  assert.match(route, /export (?:async )?function GET\b/)
  assert.match(route, /frontendIdentity\(Object\.values\(sitesById\)\)/)
  assert.match(route, /'Cache-Control': 'no-store'/)
  assert.match(route, /dynamic = 'force-dynamic'/)
  assert.doesNotMatch(route, /export (?:async )?function (?:POST|PUT|PATCH|DELETE)\b/)
})
