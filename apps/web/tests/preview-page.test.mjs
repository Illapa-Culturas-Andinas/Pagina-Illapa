import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { afterEach, beforeEach } from 'node:test'
import { readPreviewPage } from '../src/adapters/preview-page.ts'
import { resolveCmsAssetUrl } from '../src/adapters/public-page-v2.ts'
import { previewFrameAncestors, previewHeaders } from '../src/preview/headers.ts'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const token = 'v1.abc.' + 'A'.repeat(43)
const page = { schemaVersion: 2, kind: 'page', siteId: 'illapa-es', pathname: '/destinos/puno/', title: 'Puno', summary: 'Resumen',
  seo: { title: 'Puno', description: 'Descripción', indexIntent: 'noindex' }, breadcrumbs: [], components: [],
  composition: { page: { id: '42', version: '99' }, template: null } }
const preview = { kind: 'illapa-preview', version: 1, draft: { documentId: '42', versionId: '99', state: 'draft' }, unpublishedMedia: 1, page }

let originalFetch, originalCms, calls
beforeEach(() => { originalFetch = globalThis.fetch; originalCms = process.env.CMS_BASE_URL; process.env.CMS_BASE_URL = 'http://localhost:3001'; calls = [] })
afterEach(() => { globalThis.fetch = originalFetch; if (originalCms === undefined) delete process.env.CMS_BASE_URL; else process.env.CMS_BASE_URL = originalCms })
const respond = (status, body) => { globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response(JSON.stringify(body ?? {}), { status }) } }

test('HU-04: la web reenvía el token al CMS en una cabecera, sin caché y sin ponerlo en la URL', async () => {
  respond(200, preview)
  const result = await readPreviewPage('illapa-es', token)
  assert.equal(result.status, 'ready')
  assert.equal(result.preview.draft.versionId, '99')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'http://localhost:3001/api/editorial/preview-page?siteId=illapa-es')
  assert.equal(calls[0].init.headers['x-illapa-preview-token'], token)
  assert.equal(calls[0].init.cache, 'no-store')
  assert.equal(calls[0].init.redirect, 'error')
  assert.ok(!calls[0].url.includes(token))
})

test('HU-04: sin token con forma válida no se consulta al CMS', async () => {
  respond(200, preview)
  for (const value of [undefined, '', 'abc', ['a', 'b'], 'v1.abc.corto']) assert.deepEqual(await readPreviewPage('illapa-es', value), { status: 'expired' })
  assert.equal(calls.length, 0)
})

test('HU-04: el 404 del CMS es «caducada», el 409 «no disponible» y lo demás, fallo', async () => {
  respond(404); assert.deepEqual(await readPreviewPage('illapa-es', token), { status: 'expired' })
  respond(409); assert.deepEqual(await readPreviewPage('illapa-es', token), { status: 'unavailable' })
  respond(503); assert.deepEqual(await readPreviewPage('illapa-es', token), { status: 'failed' })
  globalThis.fetch = async () => { throw new Error('secreto en el error') }
  assert.deepEqual(await readPreviewPage('illapa-es', token), { status: 'failed' })
})

test('HU-04: no se acepta una respuesta que no sea una vista previa de ese sitio', async () => {
  respond(200, { ...preview, kind: 'otro' }); assert.equal((await readPreviewPage('illapa-es', token)).status, 'failed')
  respond(200, page); assert.equal((await readPreviewPage('illapa-es', token)).status, 'failed')
  respond(200, preview); assert.equal((await readPreviewPage('illapa-en', token)).status, 'failed')
  delete process.env.CMS_BASE_URL
  assert.equal((await readPreviewPage('illapa-es', token)).status, 'failed')
})

test('HU-04: las imágenes firmadas de la vista previa se resuelven solo contra el CMS configurado', () => {
  assert.equal(resolveCmsAssetUrl('/api/editorial/preview-image?token=' + token, 'http://localhost:3001'), 'http://localhost:3001/api/editorial/preview-image?token=' + token)
  assert.equal(resolveCmsAssetUrl('/api/editorial/preview-page?siteId=illapa-es', 'http://localhost:3001'), null)
  assert.equal(resolveCmsAssetUrl('/api/users', 'http://localhost:3001'), null)
  assert.equal(resolveCmsAssetUrl('//evil.example/api/editorial/preview-image', 'http://localhost:3001'), null)
})

test('HU-04: cabeceras de /preview: sin índice, sin caché, sin Referer y solo enmarcable por el CMS', () => {
  const headers = previewHeaders({ CMS_BASE_URL: 'http://localhost:3001/' })
  assert.equal(headers['X-Robots-Tag'], 'noindex, nofollow')
  assert.match(headers['Cache-Control'], /no-store/)
  assert.equal(headers['Referrer-Policy'], 'no-referrer')
  assert.equal(headers['Content-Security-Policy'], 'frame-ancestors http://localhost:3001')
  assert.equal(previewFrameAncestors({ CMS_BASE_URL: 'https://cms.illapa.example/admin', CMS_ADMIN_ORIGINS: 'http://127.0.0.1:3001, https://cms.illapa.example' }),
    'frame-ancestors https://cms.illapa.example http://127.0.0.1:3001')
  // Sin origen válido nadie puede enmarcarla; nunca un comodín.
  for (const env of [{}, { CMS_BASE_URL: 'no-es-url' }, { CMS_BASE_URL: 'javascript:alert(1)' }, { CMS_ADMIN_ORIGINS: '*' }, { CMS_BASE_URL: 'https://user:pass@cms.example' }]) {
    assert.equal(previewFrameAncestors(env), "frame-ancestors 'none'")
  }
})

test('HU-04: la ruta /preview existe, no se indexa, no usa draftMode ni HTML sin escapar, y el proxy cubre toda la ruta', () => {
  const route = readFileSync(join(root, 'src/app/preview/[siteId]/page.tsx'), 'utf8')
  const layout = readFileSync(join(root, 'src/app/preview/[siteId]/layout.tsx'), 'utf8')
  const proxy = readFileSync(join(root, 'src/proxy.ts'), 'utf8')
  for (const source of [route, layout]) {
    assert.match(source, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/)
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|draftMode|cookies\(/)
  }
  assert.match(route, /await connection\(\)/)
  assert.match(proxy, /matcher:\s*\['\/preview',\s*'\/preview\/:path\*'\]/)
  assert.match(proxy, /previewHeaders\(process\.env\)/)
  assert.ok(existsSync(join(root, 'src/preview/strip-token.tsx')))
})
