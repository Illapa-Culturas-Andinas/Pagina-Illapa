import assert from 'node:assert/strict'
import { test } from 'node:test'
import { saveAnswer, savedAnswer, startMeasurement } from '../src/lib/measurement.ts'

function browser(hostname = 'es.ejemplo.com', cookies = '') {
  const stored = new Map()
  const scripts = []
  const written = []
  return {
    scripts,
    written,
    location: { hostname },
    localStorage: {
      getItem: key => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
      removeItem: key => stored.delete(key),
    },
    document: {
      get cookie() {
        return cookies
      },
      set cookie(value) {
        written.push(value)
      },
      createElement: () => ({}),
      head: { append: script => scripts.push(script.src) },
    },
  }
}

test('recuerda la respuesta y, sin dónde guardarla, no mide', () => {
  const page = browser()
  assert.equal(savedAnswer(page), null)
  saveAnswer(page, 'yes')
  assert.equal(savedAnswer(page), 'yes')
  saveAnswer(page, null)
  assert.equal(savedAnswer(page), null)
  const blocked = {
    ...browser(),
    get localStorage() {
      throw new Error('bloqueado')
    },
  }
  assert.equal(savedAnswer(blocked), 'no')
  saveAnswer(blocked, 'no')
})

test('al retirar el permiso borra las cookies de medición y no toca las demás', () => {
  const page = browser('es.ejemplo.com', '_ga=1; _ga_ABC=2; _clck=3; idioma=es')
  saveAnswer(page, null)
  assert.ok(page.written.includes('_ga=; path=/; max-age=0; domain=.ejemplo.com'))
  assert.ok(page.written.some(cookie => cookie.startsWith('_ga_ABC=')))
  assert.ok(page.written.some(cookie => cookie.startsWith('_clck=')))
  assert.ok(!page.written.some(cookie => cookie.startsWith('idioma')))
})

test('carga solo lo que el sitio tiene, con el permiso de publicidad denegado por delante', () => {
  const page = browser()
  startMeasurement(page, { analytics: 'G-ABC1234567' })
  assert.deepEqual(page.scripts, ['https://www.googletagmanager.com/gtag/js?id=G-ABC1234567'])
  const orders = page.dataLayer.map(order => Array.from(order))
  assert.deepEqual(orders[0].slice(0, 2), ['consent', 'default'])
  assert.equal(orders[0][2].ad_storage, 'denied')
  assert.equal(orders[0][2].analytics_storage, 'granted')
  assert.deepEqual(orders[2], ['config', 'G-ABC1234567'])
  assert.equal(page.clarity, undefined)

  const managed = browser()
  startMeasurement(managed, { tagManager: 'GTM-ABC1234', clarity: 'abcd1234ef' })
  assert.deepEqual(managed.scripts, [
    'https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234',
    'https://www.clarity.ms/tag/abcd1234ef',
  ])
  assert.equal(managed.dataLayer[1].event, 'gtm.js')
  assert.equal(managed.clarity.q[0][0], 'consentv2')
})
