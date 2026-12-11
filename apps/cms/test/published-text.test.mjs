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
