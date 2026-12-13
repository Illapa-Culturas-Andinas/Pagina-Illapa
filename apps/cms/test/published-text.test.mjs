import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publishedFrameTitle, publishedReason, publishedSiteReason } from '../src/admin/editorial/publishedText.ts'

test('HU-01: «Ver» explica por qué no hay página publicada que mostrar', () => {
  const url = 'http://localhost:3000/es/destinos/puno/'
  assert.equal(publishedReason({ url, pathname: '/destinos/puno/', unavailable: null }), null)
  // El motivo del sitio manda sobre el de la página: sin web no se ve ninguna.
  assert.deepEqual(publishedReason({ url: null, pathname: '/destinos/puno/', unavailable: 'sin-url' }), { scope: 'site', short: 'Sitio sin URL del frontend' })
  assert.deepEqual(publishedReason({ url: null, pathname: null, unavailable: 'sin-url' }), { scope: 'site', short: 'Sitio sin URL del frontend' })
  assert.deepEqual(publishedReason({ url: null, pathname: '/destinos/puno/', unavailable: 'sin-ruta-base' }), { scope: 'site', short: 'Falta comprobar la web del sitio' })
  assert.deepEqual(publishedReason({ url: null, pathname: null, unavailable: null }), { scope: 'page', short: 'Sin versión publicada' })
  assert.deepEqual(publishedReason({ url: null, pathname: '/api/identity/', unavailable: null }), { scope: 'page', short: 'La web no sirve esta ruta' })
  assert.match(publishedSiteReason('sin-url'), /no tiene registrada la URL de su web/)
  assert.match(publishedSiteReason('sin-url'), /ficha del sitio/)
  assert.match(publishedSiteReason('sin-ruta-base'), /vuelva a guardar/)
  assert.equal(publishedSiteReason(null), null)
  assert.equal(publishedSiteReason('otro'), null)
  assert.equal(publishedFrameTitle('Puno'), 'Página publicada: Puno')
})

test('HU-04: el enlace de vista previa solo se compone con datos válidos y la versión solo recarga el marco', async () => {
  const { previewAvailable, previewFrameTitle, previewLinkHref } = await import('../src/admin/editorial/publishedText.ts')
  assert.equal(previewLinkHref('illapa-es', '42', '99'), '/api/editorial/preview-link?siteId=illapa-es&id=42&v=99')
  assert.equal(previewLinkHref('illapa-es', '42', null), '/api/editorial/preview-link?siteId=illapa-es&id=42')
  assert.equal(previewLinkHref('illapa-es', '42', 'x&id=7'), '/api/editorial/preview-link?siteId=illapa-es&id=42')
  for (const [site, id] of [['', '42'], ['Illapa', '42'], ['illapa-es', ''], ['illapa-es', '0'], ['illapa-es', '4&siteId=otro'], ['a/../b', '1']]) {
    assert.equal(previewLinkHref(site, id, '1'), null)
  }
  // Basta con la web registrada: la ruta base solo hace falta para la página publicada.
  assert.equal(previewAvailable(null), true)
  assert.equal(previewAvailable('sin-ruta-base'), true)
  assert.equal(previewAvailable('sin-url'), false)
  assert.equal(previewFrameTitle('Puno'), 'Vista previa del borrador: Puno')
})
