// Recorrido de extremo a extremo contra la plataforma en marcha y sembrada (docker compose up + seed).
//   ILLAPA_ADMIN_EMAIL=… ILLAPA_ADMIN_PASSWORD=… ILLAPA_EDITOR_EMAIL=… ILLAPA_EDITOR_PASSWORD=… \
//     node --test apps/cms/test/platform.integration.mjs
// Demuestra lo que la plataforma promete: dos roles, sitios aislados, borradores privados,
// plantillas que se propagan y componentes con datos propios en cada página.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'

const cms = process.env.CMS_URL ?? 'http://localhost:3001'
const web = process.env.WEB_URL ?? 'http://localhost:3000'
const credentials = role => ({ email: process.env[`ILLAPA_${role}_EMAIL`], password: process.env[`ILLAPA_${role}_PASSWORD`] })

async function call(path, { token, method = 'GET', body } = {}) {
  const response = await fetch(cms + path, { method, headers: { ...(token ? { Authorization: `JWT ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* respuesta sin cuerpo JSON */ }
  return { status: response.status, json }
}
const login = async role => {
  const { status, json } = await call('/api/users/login', { method: 'POST', body: credentials(role) })
  assert.equal(status, 200, `inicio de sesión de ${role}`)
  return { token: json.token, user: json.user }
}
const publicPage = (site, path) => call(`/api/public/page?site=${site}&path=${encodeURIComponent(path)}`)
const types = page => page.components.map(component => component.type)

let admin, editor, sites, tour, created

before(async () => {
  admin = await login('ADMIN'); editor = await login('EDITOR')
  sites = Object.fromEntries((await call('/api/sites?limit=10&depth=0', { token: admin.token })).json.docs.map(site => [site.siteId, site.id]))
  tour = (await call('/api/templates?where[key][equals]=tour&depth=0', { token: admin.token })).json.docs[0]
})
after(async () => {
  if (created) await call(`/api/pages/${created}`, { token: admin.token, method: 'DELETE' })
})

test('sin sesión solo se lee lo publicado, por el contrato público', async () => {
  for (const [path, expected] of [['/api/users', 403], ['/api/activity', 403], ['/api/sites', 403], ['/api/templates', 403]]) assert.equal((await call(path)).status, expected, path)
  const pages = await call('/api/pages?limit=100&depth=0&draft=true')
  assert.ok(pages.json.docs.length > 0 && pages.json.docs.every(page => page._status === 'published'))
  const home = await publicPage('illapa-en', '/')
  assert.equal(home.status, 200); assert.equal(home.json.template, 'home'); assert.equal(types(home.json)[0], 'hero')
  assert.equal((await publicPage('illapa-en', '/no-such-page/')).status, 404)
  assert.equal((await publicPage('otro-sitio', '/')).status, 404)
  assert.equal((await call('/api/public/preview?id=1&token=1.x')).status, 404, 'la vista previa exige un enlace firmado')
  for (const method of ['POST', 'DELETE']) assert.ok([403, 404, 405].includes((await call('/api/public/page?site=illapa-en&path=%2F', { method })).status))
})

test('el editor trabaja solo en sus sitios y no administra la plataforma', async () => {
  assert.equal(editor.user.role, 'editor')
  const mine = (await call('/api/sites?depth=0', { token: editor.token })).json.docs
  assert.deepEqual(mine.map(site => site.siteId), ['illapa-es'])
  const pages = (await call('/api/pages?limit=100&depth=0', { token: editor.token })).json.docs
  assert.ok(pages.length > 0 && pages.every(page => page.site === sites['illapa-es']), 'solo ve páginas de su sitio')
  assert.equal((await call('/api/users', { token: editor.token, method: 'POST', body: { name: 'x', email: 'x@example.test', password: 'una-clave-larga', role: 'admin' } })).status, 403)
  assert.equal((await call('/api/pages?draft=true', { token: editor.token, method: 'POST', body: { title: 'Intrusa', site: sites['illapa-en'], _status: 'draft' } })).status, 403)
  assert.equal((await call(`/api/templates/${tour.id}`, { token: editor.token, method: 'DELETE' })).status, 403)
  assert.equal((await call('/api/activity', { token: editor.token })).status, 403)
  await call(`/api/users/${editor.user.id}`, { token: editor.token, method: 'PATCH', body: { role: 'admin' } })
  assert.equal((await call(`/api/users/${editor.user.id}?depth=0`, { token: admin.token })).json.role, 'editor', 'nadie se asciende a sí mismo')
  assert.equal((await call(`/api/users/${admin.user.id}`, { token: admin.token, method: 'DELETE' })).status, 403, 'un administrador no elimina su propia cuenta')
})

test('una página nueva recibe los componentes de su plantilla y su borrador no es público', async () => {
  const draft = await call('/api/pages?draft=true', { token: editor.token, method: 'POST', body: { title: 'Tour de prueba integración', site: sites['illapa-es'], template: tour.id, _status: 'draft' } })
  assert.equal(draft.status, 201, JSON.stringify(draft.json))
  created = draft.json.doc.id
  assert.equal(draft.json.doc.path, '/tour-de-prueba-integracion/')
  assert.deepEqual(draft.json.doc.components.map(block => block.blockType), tour.slots.map(slot => slot.component), 'un bloque por componente de la plantilla, en su orden')
  assert.equal((await publicPage('illapa-es', '/tour-de-prueba-integracion/')).status, 404, 'el borrador no se publica solo')
  assert.equal((await fetch(`${web}/es/tour-de-prueba-integracion/`)).status, 404)
  const duplicate = await call('/api/pages?draft=true', { token: editor.token, method: 'POST', body: { title: 'Tour de prueba integración', site: sites['illapa-es'], _status: 'draft' } })
  assert.equal(duplicate.status, 400, 'una ruta, una página')
})

test('el editor completa los componentes y publica: cada página tiene sus propios datos', async () => {
  const doc = (await call(`/api/pages/${created}?draft=true&depth=0`, { token: editor.token })).json
  const components = doc.components.map(block =>
    block.blockType === 'hero' ? { ...block, heading: 'Tour de prueba' }
    : block.blockType === 'faq' ? { ...block, items: [{ question: '¿Una?', answer: 'Sí.' }, { question: '¿Dos?', answer: 'También.' }] }
    : block.blockType === 'itinerary' ? { ...block, days: [{ title: 'Día 1' }, { title: 'Día 2' }, { title: 'Día 3' }] }
    : block)
  const published = await call(`/api/pages/${created}`, { token: editor.token, method: 'PATCH', body: { components, _status: 'published' } })
  assert.equal(published.status, 200, JSON.stringify(published.json))
  const page = (await publicPage('illapa-es', '/tour-de-prueba-integracion/')).json
  // Los componentes sin contenido no se muestran; el contacto siempre, con el WhatsApp del sitio.
  assert.deepEqual(types(page), ['hero', 'itinerary', 'faq', 'contact'])
  assert.equal(page.components[2].items.length, 2); assert.equal(page.components[1].days.length, 3)
  const cusco = (await publicPage('illapa-es', '/tours/culturales/cusco-7-dias/')).json
  assert.equal(cusco.components.find(component => component.type === 'faq').items.length, 5, 'el FAQ de otro tour no cambia')
  assert.equal(cusco.components.find(component => component.type === 'itinerary').days.length, 7)
  const html = await (await fetch(`${web}/es/tour-de-prueba-integracion/`)).text()
  assert.match(html, /<h1[^>]*>Tour de prueba<\/h1>/); assert.match(html, /¿Dos\?/); assert.match(html, /<html lang="es"/)
})

test('reordenar la plantilla cambia todas sus páginas, en todos los sitios, sin editarlas', async () => {
  const before = { es: (await publicPage('illapa-es', '/tours/culturales/cusco-7-dias/')).json, en: (await publicPage('illapa-en', '/tours/cultural/cusco-7-days/')).json }
  const faq = tour.slots.find(slot => slot.component === 'faq'), rest = tour.slots.filter(slot => slot !== faq)
  // El editor sube «Preguntas frecuentes» justo debajo de la portada.
  const moved = await call(`/api/templates/${tour.id}`, { token: editor.token, method: 'PATCH', body: { slots: [rest[0], faq, ...rest.slice(1)] } })
  assert.equal(moved.status, 200, JSON.stringify(moved.json))
  try {
    for (const [site, path, original] of [['illapa-es', '/tours/culturales/cusco-7-dias/', before.es], ['illapa-en', '/tours/cultural/cusco-7-days/', before.en]]) {
      const now = (await publicPage(site, path)).json
      assert.deepEqual(types(now).slice(0, 2), ['hero', 'faq'], `${site}: nuevo orden`)
      assert.deepEqual([...types(now)].sort(), [...types(original)].sort(), `${site}: mismos componentes`)
      const pick = page => page.components.find(component => component.type === 'faq')
      assert.deepEqual(pick(now), pick(original), `${site}: el contenido no se toca`)
    }
  } finally {
    await call(`/api/templates/${tour.id}`, { token: admin.token, method: 'PATCH', body: { slots: tour.slots } })
  }
  assert.deepEqual(types((await publicPage('illapa-es', '/tours/culturales/cusco-7-dias/')).json), types(before.es), 'orden restaurado')
})

test('la actividad queda registrada y solo la ve el administrador', async () => {
  const { json } = await call('/api/activity?limit=30&sort=-createdAt&depth=0', { token: admin.token })
  const mine = json.docs.filter(entry => entry.user === editor.user.id)
  assert.ok(mine.some(entry => entry.action === 'publish' && entry.targetCollection === 'pages' && entry.documentId === String(created)), 'publicación del editor')
  assert.ok(mine.some(entry => entry.action === 'update' && entry.targetCollection === 'templates'), 'cambio de plantilla del editor')
  assert.ok(mine.some(entry => entry.action === 'login'))
  assert.equal((await call('/api/activity', { token: admin.token, method: 'POST', body: { action: 'login', targetCollection: 'users' } })).status, 403, 'nadie escribe actividad a mano')
})

test('la web sirve los tres mercados, cada uno en su idioma', async () => {
  for (const [path, lang, text] of [['/', 'en', 'Explore the wonders'], ['/es/', 'es', 'Explore las maravillas'], ['/pt/', 'pt', 'Explore as maravilhas']]) {
    const response = await fetch(web + path)
    const html = await response.text()
    assert.equal(response.status, 200, path); assert.match(html, new RegExp(`<html lang="${lang}"`)); assert.ok(html.includes(text), path)
    assert.match(html, /noindex/, 'sin indexación hasta aprobar dominios')
  }
  const preview = await fetch(`${web}/preview/illapa-es/?id=1&token=x`)
  assert.match(preview.headers.get('content-security-policy') ?? '', /frame-ancestors http:\/\/localhost:3001/)
  assert.equal(preview.headers.get('cache-control'), 'no-store')
})
