import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hrefOf, isExternal, marketOf, pathOf, siteId } from '../src/lib/site.ts'
import { longDate, messagesFor, price } from '../src/lib/messages/index.ts'
import { imageSrc, resolved } from '../src/lib/image.ts'

test('cada despliegue sirve un sitio: el de SITE_ID, con el idioma que declara el CMS', () => {
  process.env.SITE_ID = 'acme-fr'
  assert.equal(siteId(), 'acme-fr')
  assert.deepEqual(marketOf({ locale: 'pt' }), { siteId: 'acme-fr', locale: 'pt' })
  assert.deepEqual(marketOf(null), { siteId: 'acme-fr', locale: 'en' }, 'sin CMS, un idioma por defecto')
  delete process.env.SITE_ID
  assert.equal(siteId(), 'main')
})

test('rutas e identificación de enlaces externos', () => {
  assert.equal(pathOf([]), '/')
  assert.equal(pathOf(undefined), '/')
  assert.equal(pathOf(['tours', 'cusco']), '/tours/cusco/')
  assert.equal(isExternal('https://wa.me/51'), true)
  assert.equal(isExternal('/tours/'), false)
  assert.equal(isExternal('mailto:a@b.c'), false)
})

test('un mercado publicado en una carpeta la antepone a sus enlaces internos, una sola vez', () => {
  assert.equal(hrefOf('/tours/'), '/tours/', 'con dominio propio, nada cambia')
  process.env.WEB_BASE_PATH = '/es'
  try {
    assert.equal(hrefOf('/tours/?page=2'), '/es/tours/?page=2')
    assert.equal(hrefOf('/'), '/es/')
    assert.equal(hrefOf('/es/tours/'), '/es/tours/')
    assert.equal(hrefOf('/especiales/'), '/es/especiales/')
    for (const outside of ['https://wa.me/51', '//cdn.example/a', '#faq', 'mailto:a@b.c'])
      assert.equal(hrefOf(outside), outside)
  } finally {
    delete process.env.WEB_BASE_PATH
  }
})

test('las imágenes se piden a la dirección pública del CMS', () => {
  process.env.CMS_BASE_URL = 'http://cms:3001'
  process.env.CMS_PUBLIC_URL = 'https://cms.example/'
  const image = { url: '/api/media/file/a.webp', alt: 'a', width: 1, height: 1 }
  assert.equal(imageSrc(image), 'https://cms.example/api/media/file/a.webp', 'nunca la dirección interna')
  assert.equal(imageSrc({ ...image, url: 'https://cdn.example/a.webp' }), 'https://cdn.example/a.webp')
  assert.equal(resolved(image).url, 'https://cms.example/api/media/file/a.webp')
  assert.equal(resolved(undefined), undefined)
})

test('la interfaz tiene los mismos textos en los tres idiomas', () => {
  const keys = Object.keys(messagesFor('en')).sort()
  for (const locale of ['en', 'es', 'pt']) {
    assert.deepEqual(Object.keys(messagesFor(locale)).sort(), keys, locale)
    assert.ok(
      Object.values(messagesFor(locale)).every(value => value.trim()),
      locale,
    )
  }
  assert.equal(messagesFor('fr'), messagesFor('en'), 'un idioma sin traducir usa el inglés')
  assert.match(price(900, 'USD', 'es'), /900/)
  assert.match(price(900, 'XXXX', 'es'), /900/)
  assert.match(longDate('2025-05-30T00:00:00.000Z', 'es'), /30 de mayo de 2025/)
})
