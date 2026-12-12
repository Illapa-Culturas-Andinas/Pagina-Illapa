import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import { previewExpiry, previewPageTtlSeconds, signPreview, verifyPreview } from '../src/editorial/preview/token.ts'
import { frontendPreviewPath, isPreviewPageV1, isPreviewTokenShape, previewKind } from '../../../packages/contracts/preview-v1.ts'

const secret = 'secreto-de-prueba-suficientemente-largo'
const now = Date.UTC(2026, 11, 11, 12, 0, 0)
const page = { purpose: 'page', siteId: 'illapa-es', documentId: '42', actorId: '7', exp: previewExpiry(previewPageTtlSeconds, now) }
const image = { purpose: 'image', siteId: 'illapa-es', mediaId: '9', variant: 'card', exp: previewExpiry(60, now) }

test('HU-04: un token de página íntegro y vigente devuelve lo firmado', () => {
  const token = signPreview(secret, page)
  assert.ok(isPreviewTokenShape(token))
  assert.deepEqual(verifyPreview(secret, token, 'page', now), page)
})

test('HU-04: el token caduca', () => {
  const token = signPreview(secret, page)
  assert.deepEqual(verifyPreview(secret, token, 'page', now + (previewPageTtlSeconds - 1) * 1000), page)
  assert.equal(verifyPreview(secret, token, 'page', now + previewPageTtlSeconds * 1000), null)
  assert.equal(verifyPreview(secret, token, 'page', now + 24 * 3600 * 1000), null)
})

test('HU-04: cualquier alteración del cuerpo o de la firma invalida el token', () => {
  const token = signPreview(secret, page)
  const [version, body, signature] = token.split('.')
  const forged = Buffer.from(JSON.stringify({ ...page, siteId: 'illapa-en' })).toString('base64url')
  assert.equal(verifyPreview(secret, `${version}.${forged}.${signature}`, 'page', now), null)
  const other = Buffer.from(JSON.stringify({ ...page, documentId: '43' })).toString('base64url')
  assert.equal(verifyPreview(secret, `${version}.${other}.${signature}`, 'page', now), null)
  const later = Buffer.from(JSON.stringify({ ...page, exp: page.exp + 3600 })).toString('base64url')
  assert.equal(verifyPreview(secret, `${version}.${later}.${signature}`, 'page', now), null)
  const flipped = signature.slice(0, -1) + (signature.endsWith('A') ? 'B' : 'A')
  assert.equal(verifyPreview(secret, `${version}.${body}.${flipped}`, 'page', now), null)
  assert.equal(verifyPreview(secret, `v2.${body}.${signature}`, 'page', now), null)
  assert.equal(verifyPreview(secret, `${version}.${body}`, 'page', now), null)
  assert.equal(verifyPreview(secret, `${token}.x`, 'page', now), null)
  assert.equal(verifyPreview(secret, `${version}.${body}=.${signature}`, 'page', now), null)
})

test('HU-04: otro secreto o una firma sin la etiqueta de dominio no valen', () => {
  const token = signPreview(secret, page)
  assert.equal(verifyPreview('otro-secreto-suficientemente-largo!!', token, 'page', now), null)
  const body = token.split('.')[1]
  // Mismo secreto, pero firmado como lo haría otro uso (sin la etiqueta de la vista previa).
  const plain = createHmac('sha256', secret).update(body).digest('base64url')
  assert.equal(verifyPreview(secret, `v1.${body}.${plain}`, 'page', now), null)
  const listing = createHmac('sha256', secret).update(JSON.stringify(['illapa/public/v2/listing', body])).digest('base64url')
  assert.equal(verifyPreview(secret, `v1.${body}.${listing}`, 'page', now), null)
})

test('HU-04: un token de imagen no sirve como token de página, ni al revés', () => {
  const pageToken = signPreview(secret, page)
  const imageToken = signPreview(secret, image)
  assert.deepEqual(verifyPreview(secret, imageToken, 'image', now), image)
  assert.equal(verifyPreview(secret, imageToken, 'page', now), null)
  assert.equal(verifyPreview(secret, pageToken, 'image', now), null)
})

test('HU-04: no se firma ni se acepta nada con datos fuera de forma', () => {
  assert.throws(() => signPreview(secret, { ...page, siteId: 'Illapa ES' }))
  assert.throws(() => signPreview(secret, { ...page, documentId: '0' }))
  assert.throws(() => signPreview(secret, { ...page, extra: true }))
  assert.throws(() => signPreview(secret, { ...image, variant: '../x' }))
  assert.throws(() => signPreview('corto', page))
  for (const value of [null, undefined, 42, '', 'v1..', 'a.b.c', 'x'.repeat(2000)]) assert.equal(verifyPreview(secret, value, 'page', now), null)
  // Cuerpo firmado correctamente pero con campos de más: no se acepta.
  const body = Buffer.from(JSON.stringify({ ...page, admin: true })).toString('base64url')
  const signed = createHmac('sha256', secret).update(JSON.stringify(['illapa/preview/v1', body])).digest('base64url')
  assert.equal(verifyPreview(secret, `v1.${body}.${signed}`, 'page', now), null)
})

test('HU-04: contrato de la vista previa', () => {
  assert.equal(frontendPreviewPath('illapa-es'), '/preview/illapa-es/')
  for (const value of ['', 'Illapa', '../x', 'a/b', 42, null]) assert.equal(frontendPreviewPath(value), null)
  assert.equal(isPreviewTokenShape('v1.abc.' + 'A'.repeat(43)), true)
  for (const value of ['v1.abc.' + 'A'.repeat(42), 'v2.abc.' + 'A'.repeat(43), 'v1.a b.' + 'A'.repeat(43), 'v1.' + 'a'.repeat(1200) + '.' + 'A'.repeat(43), null]) {
    assert.equal(isPreviewTokenShape(value), false)
  }
  const publicPage = { schemaVersion: 2, kind: 'page', siteId: 'illapa-es', pathname: '/destinos/puno/', title: 'Puno', summary: 'Resumen',
    seo: { title: 'Puno', description: 'Descripción', indexIntent: 'noindex' }, breadcrumbs: [], components: [],
    composition: { page: { id: '42', version: '99' }, template: null } }
  const preview = { kind: previewKind, version: 1, draft: { documentId: '42', versionId: '99', state: 'draft' }, unpublishedMedia: 0, page: publicPage }
  // La página debe ser una DTO v2 válida: si el validador v2 la rechaza, la vista previa también.
  const accepted = isPreviewPageV1(preview)
  assert.equal(isPreviewPageV1({ ...preview, kind: 'otro' }), false)
  assert.equal(isPreviewPageV1({ ...preview, version: 2 }), false)
  assert.equal(isPreviewPageV1({ ...preview, extra: 1 }), false)
  assert.equal(isPreviewPageV1({ ...preview, unpublishedMedia: -1 }), false)
  assert.equal(isPreviewPageV1({ ...preview, draft: { documentId: '42', versionId: 'x', state: 'draft' } }), false)
  assert.equal(isPreviewPageV1({ ...preview, page: { ...publicPage, schemaVersion: 1 } }), false)
  assert.equal(accepted, true)
})
