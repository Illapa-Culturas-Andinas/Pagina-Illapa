import assert from 'node:assert/strict'
import { test } from 'node:test'
import { frontendUnavailable, publishedPageUrl, readSiteFrontend } from '../src/editorial/publishedUrl.ts'

const web = 'http://localhost:3000'
const en = { url: web, basePath: '/', otherBasePaths: ['/es/', '/pt/'] }
const es = { url: web, basePath: '/es/', otherBasePaths: ['/', '/pt/'] }

test('HU-01: la URL de la página publicada es la web del sitio, su ruta base y la ruta publicada', () => {
  assert.equal(publishedPageUrl(en, '/'), 'http://localhost:3000/')
  assert.equal(publishedPageUrl(es, '/'), 'http://localhost:3000/es/')
  assert.equal(publishedPageUrl(en, '/tours/cusco/'), 'http://localhost:3000/tours/cusco/')
  assert.equal(publishedPageUrl(es, '/destinos/puno/'), 'http://localhost:3000/es/destinos/puno/')
  assert.equal(publishedPageUrl({ url: 'https://www.illapa.example', basePath: '/', otherBasePaths: [] }, '/destinos/puno/'), 'https://www.illapa.example/destinos/puno/')
  assert.equal(frontendUnavailable(en), null)
})

test('HU-01: sin URL, sin ruta base, sin publicación o en una ruta que la web no sirve no hay URL', () => {
  const noUrl = { url: null, basePath: null, otherBasePaths: [] }
  const noBase = { url: web, basePath: null, otherBasePaths: [] }
  assert.equal(frontendUnavailable(noUrl), 'sin-url')
  assert.equal(frontendUnavailable(noBase), 'sin-ruta-base')
  assert.equal(publishedPageUrl(noUrl, '/destinos/puno/'), null)
  assert.equal(publishedPageUrl(noBase, '/destinos/puno/'), null)
  assert.equal(publishedPageUrl(es, null), null)
  // Reservada por el frontend, o bajo la ruta base de otro sitio de la misma web.
  assert.equal(publishedPageUrl(es, '/api/identity/'), null)
  assert.equal(publishedPageUrl(en, '/es/destinos/'), null)
  assert.equal(publishedPageUrl(es, '/pt/lisboa/'), 'http://localhost:3000/es/pt/lisboa/')
  // Un valor guardado que no cumple el contrato nunca llega a una URL.
  assert.equal(publishedPageUrl({ url: web, basePath: 'javascript:alert(1)', otherBasePaths: [] }, '/destinos/'), null)
  assert.equal(publishedPageUrl(es, '/destinos/../admin'), null)
})

test('HU-01, límite conocido: un hermano que la web sirve pero aún sin web registrada en el CMS no protege su prefijo', () => {
  // EN comprobado en `/`; la web también sirve ES en `/es/`, pero ES sigue sin URL en el CMS.
  const enAlone = { url: web, basePath: '/', otherBasePaths: [] }
  assert.equal(publishedPageUrl(enAlone, '/es/x/'), 'http://localhost:3000/es/x/', 'misma web comprobada, nunca otro origen')
  // En cuanto ES registra su web, la ruta deja de darse por buena.
  assert.equal(publishedPageUrl({ ...enAlone, otherBasePaths: ['/es/'] }, '/es/x/'), null)
})

test('HU-01: la web del sitio se lee en una sola consulta acotada al sitio', async () => {
  const calls = []
  const query = rows => async (text, values) => { calls.push({ text, values }); return { rows } }
  assert.deepEqual(await readSiteFrontend(query([{ frontend_url: web, frontend_base_path: '/es/', others: ['/', '/pt/'] }]), 7), { url: web, basePath: '/es/', otherBasePaths: ['/', '/pt/'] })
  assert.deepEqual(await readSiteFrontend(query([{ frontend_url: null, frontend_base_path: null, others: null }]), 7), { url: null, basePath: null, otherBasePaths: [] })
  assert.deepEqual(await readSiteFrontend(query([]), 7), { url: null, basePath: null, otherBasePaths: [] })
  assert.equal(calls.length, 3)
  assert.ok(calls.every(call => call.values.length === 1 && call.values[0] === 7 && /WHERE s\.id = \$1/.test(call.text)))
})
