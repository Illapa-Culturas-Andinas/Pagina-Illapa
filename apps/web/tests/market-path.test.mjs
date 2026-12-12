import assert from 'node:assert/strict'
import test from 'node:test'
import { marketPath } from '../src/sites/market-path.ts'

const en = { id: 'illapa-en', locale: 'en', legacyPrefix: '/', homeVariant: 'editorial' }
const es = { id: 'illapa-es', locale: 'es', legacyPrefix: '/es/', homeVariant: 'standard' }
const pt = { id: 'illapa-pt', locale: 'pt', legacyPrefix: '/pt/', homeVariant: 'standard' }

test('HU-01: la ruta pública de una página es la ruta base del sitio más la ruta de la página', () => {
  assert.equal(marketPath(en, '/'), '/')
  assert.equal(marketPath(es, '/'), '/es/')
  assert.equal(marketPath(pt, '/'), '/pt/')
  assert.equal(marketPath(en, '/tours/cusco/'), '/tours/cusco/')
  assert.equal(marketPath(es, '/destinos/puno/'), '/es/destinos/puno/')
  assert.equal(marketPath(pt, '/destinos/puno/'), '/pt/destinos/puno/')
  // Dentro de ES o PT, `es` y `pt` son segmentos corrientes.
  assert.equal(marketPath(es, '/es/'), '/es/es/')
  assert.equal(marketPath(es, '/pt/lisboa/'), '/es/pt/lisboa/')
  assert.equal(marketPath(en, '/espana/'), '/espana/')
})

test('HU-01: las rutas reservadas, las de otro sitio y las mal formadas no tienen página', () => {
  for (const site of [en, es, pt]) {
    for (const pathname of ['/admin/', '/api/identity/', '/qa/es/', '/preview/illapa-es/', '/public/v2/', '/_next/static/', '/_vercel/x/', '/robots.txt/',
      '/sitemap.xml/', '/sitemap-0.xml/', '/sitemaps/', '/favicon.ico/']) assert.equal(marketPath(site, pathname), null, site.id + pathname)
    for (const pathname of ['', 'tours/', '/tours', '/Tours/', '//', '/a//b/', '/a/?b=1', '/a/#b', '/../', 7, null, undefined, '/' + 'a'.repeat(300) + '/']) {
      assert.equal(marketPath(site, pathname), null, site.id + String(pathname))
    }
  }
  // El sitio en la raíz no sirve lo que cuelga de la ruta base de los otros dos.
  for (const pathname of ['/es/', '/pt/', '/es/destinos/', '/pt/destinos/puno/']) assert.equal(marketPath(en, pathname), null, pathname)
})
