import assert from 'node:assert/strict'
import { test } from 'node:test'
import { href, isExternal, marketById, markets, resolveRoute } from '../src/lib/sites.ts'
import { longDate, messagesFor, price } from '../src/lib/messages.ts'

test('cada ruta pertenece a un mercado y a una ruta dentro de su sitio', () => {
  assert.deepEqual(resolveRoute([]), { market: markets[0], path: '/' })
  assert.equal(resolveRoute(['es']).market.siteId, 'illapa-es'); assert.equal(resolveRoute(['es']).path, '/')
  assert.deepEqual(resolveRoute(['pt', 'blog', 'x']), { market: marketById('illapa-pt'), path: '/blog/x/' })
  assert.deepEqual(resolveRoute(['tours', 'es']), { market: markets[0], path: '/tours/es/' }, 'solo el primer segmento elige mercado')
})

test('los enlaces del CMS reciben el prefijo de su mercado', () => {
  const es = marketById('illapa-es'), en = marketById('illapa-en')
  assert.equal(href(es, '/tours/'), '/es/tours/'); assert.equal(href(en, '/tours/'), '/tours/'); assert.equal(href(es, '/'), '/es/')
  assert.equal(href(es, 'https://wa.me/51'), 'https://wa.me/51'); assert.equal(isExternal('https://wa.me/51'), true); assert.equal(isExternal('/tours/'), false)
  assert.equal(marketById('otro'), undefined)
})

test('la interfaz tiene los mismos textos en los tres idiomas', () => {
  const keys = Object.keys(messagesFor('en')).sort()
  for (const market of markets) {
    assert.deepEqual(Object.keys(messagesFor(market.locale)).sort(), keys, market.locale)
    assert.ok(Object.values(messagesFor(market.locale)).every(value => value.trim()), market.locale)
  }
  assert.match(price(900, 'USD', 'es'), /900/); assert.match(price(900, 'XXXX', 'es'), /900/)
  assert.match(longDate('2025-05-30T00:00:00.000Z', 'es'), /30 de mayo de 2025/)
})
