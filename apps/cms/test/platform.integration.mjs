// Recorrido de extremo a extremo contra la plataforma en marcha y sembrada (docker compose up + seed).
//   SEED_ADMIN_EMAIL=… SEED_ADMIN_PASSWORD=… SEED_EDITOR_EMAIL=… SEED_EDITOR_PASSWORD=… \
//     node --test apps/cms/test/platform.integration.mjs
// Demuestra lo que la plataforma promete: tres roles, sitios aislados, borradores privados,
// plantillas que se propagan y componentes con datos propios en cada página.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import sharp from 'sharp'
import { totp } from '../src/shared/totp.ts'

const cms = process.env.CMS_URL ?? 'http://localhost:3001'
// Un despliegue de la web por mercado.
const webs = {
  en: process.env.WEB_URL_EN ?? 'http://localhost:3000',
  es: process.env.WEB_URL_ES ?? 'http://localhost:3003',
  pt: process.env.WEB_URL_PT ?? 'http://localhost:3004',
}
const web = webs.es
const credentials = role => ({
  email: process.env[`SEED_${role}_EMAIL`],
  password: process.env[`SEED_${role}_PASSWORD`],
})

async function call(path, { token, method = 'GET', body } = {}) {
  const response = await fetch(cms + path, {
    method,
    headers: {
      ...(token ? { Authorization: `JWT ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    /* respuesta sin cuerpo JSON */
  }
  return { status: response.status, json }
}
const login = async role => {
  const { status, json } = await call('/api/users/login', { method: 'POST', body: credentials(role) })
  assert.equal(status, 200, `inicio de sesión de ${role}`)
  return { token: json.token, user: json.user }
}
const publicPage = (site, path) => call(`/api/public/page?site=${site}&path=${encodeURIComponent(path)}`)
const types = page => page.components.map(component => component.type)
/** Repite una lectura hasta que cumple la condición (o pasan unos segundos) y devuelve la última. */
async function eventually(read, done, attempts = 20) {
  let value = await read()
  for (let attempt = 1; attempt < attempts && !done(value); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 300))
    value = await read()
  }
  return value
}

let admin, editor, sites, tour, created

before(async () => {
  admin = await login('ADMIN')
  editor = await login('EDITOR')
  sites = Object.fromEntries(
    (await call('/api/sites?limit=10&depth=0', { token: admin.token })).json.docs.map(site => [site.siteId, site.id]),
  )
  tour = (await call('/api/templates?where[key][equals]=tour&depth=0', { token: admin.token })).json.docs[0]
})
after(async () => {
  if (created) await call(`/api/pages/${created}`, { token: admin.token, method: 'DELETE' })
})

test('sin sesión solo se lee lo publicado, por el contrato público', async () => {
  // La API del panel no entrega nada sin sesión; el público solo tiene la proyección de /api/public.
  for (const path of [
    '/api/users',
    '/api/activity',
    '/api/sites',
    '/api/templates',
    '/api/pages',
    '/api/categories',
    '/api/redirects',
    '/api/globals/settings',
  ])
    assert.equal((await call(path)).status, 403, path)
  const home = await publicPage('illapa-en', '/')
  assert.equal(home.status, 200)
  assert.equal(home.json.template, 'home')
  assert.equal(types(home.json)[0], 'hero')
  assert.equal((await publicPage('illapa-en', '/no-such-page/')).status, 404)
  assert.equal((await publicPage('otro-sitio', '/')).status, 404)
  assert.equal(
    (await call('/api/public/preview?id=1&token=1.x')).status,
    404,
    'la vista previa exige un enlace firmado',
  )
  for (const method of ['POST', 'DELETE'])
    assert.ok([403, 404, 405].includes((await call('/api/public/page?site=illapa-en&path=%2F', { method })).status))
})

test('el catálogo público filtra lo publicado y se recorre por tandas', async () => {
  const list = async query => {
    const { status, json } = await call(`/api/public/pages?${query}`)
    assert.equal(status, 200, query)
    return json
  }
  const all = await list('sites=illapa-es,illapa-en&template=tour&limit=100')
  assert.ok(all.items.length > 2 && !all.more)
  assert.ok(all.items.every(({ template, url }) => template === 'tour' && /^https?:/.test(url)))
  const seen = []
  for (let after = ''; ;) {
    const page = await list(`sites=illapa-es,illapa-en&template=tour&limit=2&after=${after}`)
    seen.push(...page.items.map(({ id }) => id))
    after = page.next
    if (!page.more) break
  }
  assert.deepEqual(
    seen,
    all.items.map(({ id }) => id),
  )
  const days = await list('sites=illapa-es&template=tour&minDays=5&maxDays=8&limit=100')
  assert.ok(days.items.length && days.items.every(({ facts }) => facts.days >= 5 && facts.days <= 8))
  assert.deepEqual((await list('sites=otro-sitio')).items, [])
  assert.deepEqual((await list('')).items, [], 'sin mercado no se entrega nada')
  assert.deepEqual((await list('sites=illapa-es&updatedAfter=2100-01-01T00:00:00Z')).items, [])
  for (const bad of ['limit=x', 'minDays=-1', 'updatedAfter=ayer'])
    assert.equal((await call(`/api/public/pages?sites=illapa-es&${bad}`)).status, 400, bad)

  const { items } = (await call('/api/public/categories?sites=illapa-es')).json
  assert.ok(items.length && items.every(({ siteId }) => siteId === 'illapa-es'))
  const { category } = all.items.find(({ siteId }) => siteId === 'illapa-es')
  const { id } = items.find(({ path }) => path === category.path)
  const inside = await list(`sites=illapa-es&category=${id}&limit=100`)
  assert.ok(inside.items.some(item => item.category?.path === category.path))

  const [first] = all.items
  const found = (await call(`/api/public/document?id=${first.id}`)).json
  assert.deepEqual([found.siteId, found.page.path], [first.siteId, first.path])
  for (const missing of ['0', '999999', 'x'])
    assert.equal((await call(`/api/public/document?id=${missing}`)).status, 404, missing)
})

test('el editor trabaja solo en sus sitios y no administra la plataforma', async () => {
  assert.equal(editor.user.role, 'editor')
  const mine = (await call('/api/sites?depth=0', { token: editor.token })).json.docs
  assert.deepEqual(
    mine.map(site => site.siteId),
    ['illapa-es'],
  )
  const pages = (await call('/api/pages?limit=100&depth=0', { token: editor.token })).json.docs
  assert.ok(pages.length > 0 && pages.every(page => page.site === sites['illapa-es']), 'solo ve páginas de su sitio')
  assert.equal(
    (
      await call('/api/users', {
        token: editor.token,
        method: 'POST',
        body: { name: 'x', email: 'x@example.test', password: 'una-clave-larga', role: 'admin' },
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await call('/api/pages?draft=true', {
        token: editor.token,
        method: 'POST',
        body: { title: 'Intrusa', site: sites['illapa-en'], _status: 'draft' },
      })
    ).status,
    403,
  )
  assert.equal((await call(`/api/templates/${tour.id}`, { token: editor.token, method: 'DELETE' })).status, 403)
  assert.equal((await call('/api/activity', { token: editor.token })).status, 403)
  await call(`/api/users/${editor.user.id}`, { token: editor.token, method: 'PATCH', body: { role: 'admin' } })
  assert.equal(
    (await call(`/api/users/${editor.user.id}?depth=0`, { token: admin.token })).json.role,
    'editor',
    'nadie se asciende a sí mismo',
  )
  assert.equal(
    (await call(`/api/users/${admin.user.id}`, { token: admin.token, method: 'DELETE' })).status,
    403,
    'un administrador no elimina su propia cuenta',
  )
})

test('una página nueva recibe los componentes de su plantilla y su borrador no es público', async () => {
  const draft = await call('/api/pages?draft=true', {
    token: editor.token,
    method: 'POST',
    body: { title: 'Tour de prueba integración', site: sites['illapa-es'], template: tour.id, _status: 'draft' },
  })
  assert.equal(draft.status, 201, JSON.stringify(draft.json))
  created = draft.json.doc.id
  assert.equal(draft.json.doc.path, '/tour-de-prueba-integracion/')
  assert.deepEqual(
    draft.json.doc.components.map(block => block.blockType),
    tour.slots.map(slot => slot.component),
    'un bloque por componente de la plantilla, en su orden',
  )
  assert.equal(
    (await publicPage('illapa-es', '/tour-de-prueba-integracion/')).status,
    404,
    'el borrador no se publica solo',
  )
  assert.equal((await fetch(`${web}/tour-de-prueba-integracion/`)).status, 404)
  const duplicate = await call('/api/pages?draft=true', {
    token: editor.token,
    method: 'POST',
    body: { title: 'Tour de prueba integración', site: sites['illapa-es'], _status: 'draft' },
  })
  assert.equal(duplicate.status, 400, 'una ruta, una página')
})

test('el editor completa los componentes y publica: cada página tiene sus propios datos', async () => {
  const doc = (await call(`/api/pages/${created}?draft=true&depth=0`, { token: editor.token })).json
  const components = doc.components.map(block =>
    block.blockType === 'hero'
      ? { ...block, heading: 'Tour de prueba' }
      : block.blockType === 'faq'
        ? {
            ...block,
            items: [
              { question: '¿Una?', answer: 'Sí.' },
              { question: '¿Dos?', answer: 'También.' },
            ],
          }
        : block.blockType === 'itinerary'
          ? { ...block, days: [{ title: 'Día 1' }, { title: 'Día 2' }, { title: 'Día 3' }] }
          : block,
  )
  const published = await call(`/api/pages/${created}`, {
    token: editor.token,
    method: 'PATCH',
    body: { components, _status: 'published' },
  })
  assert.equal(published.status, 200, JSON.stringify(published.json))
  const page = (await publicPage('illapa-es', '/tour-de-prueba-integracion/')).json
  // Los componentes sin contenido no se muestran; el contacto siempre, con el WhatsApp del sitio.
  assert.deepEqual(types(page), ['hero', 'itinerary', 'faq', 'contact'])
  assert.equal(page.components[2].items.length, 2)
  assert.equal(page.components[1].days.length, 3)
  const cusco = (await publicPage('illapa-es', '/tours/culturales/cusco-7-dias/')).json
  assert.equal(
    cusco.components.find(component => component.type === 'faq').items.length,
    5,
    'el FAQ de otro tour no cambia',
  )
  assert.equal(cusco.components.find(component => component.type === 'itinerary').days.length, 7)
  // Recién publicada: la web la muestra en cuanto descarta su caché.
  const html = await eventually(
    async () => (await fetch(`${web}/tour-de-prueba-integracion/`)).text(),
    text => text.includes('Tour de prueba</h1>'),
  )
  assert.match(html, /<h1[^>]*>Tour de prueba<\/h1>/)
  assert.match(html, /¿Dos\?/)
  assert.match(html, /<html lang="es"/)
})

test('reordenar la plantilla cambia todas sus páginas, en todos los sitios, sin editarlas', async () => {
  const before = {
    es: (await publicPage('illapa-es', '/tours/culturales/cusco-7-dias/')).json,
    en: (await publicPage('illapa-en', '/tours/cultural/cusco-7-days/')).json,
  }
  const faq = tour.slots.find(slot => slot.component === 'faq'),
    rest = tour.slots.filter(slot => slot !== faq)
  // El editor sube «Preguntas frecuentes» justo debajo de la portada.
  const moved = await call(`/api/templates/${tour.id}`, {
    token: editor.token,
    method: 'PATCH',
    body: { slots: [rest[0], faq, ...rest.slice(1)] },
  })
  assert.equal(moved.status, 200, JSON.stringify(moved.json))
  try {
    for (const [site, path, original] of [
      ['illapa-es', '/tours/culturales/cusco-7-dias/', before.es],
      ['illapa-en', '/tours/cultural/cusco-7-days/', before.en],
    ]) {
      const now = (await publicPage(site, path)).json
      assert.deepEqual(types(now).slice(0, 2), ['hero', 'faq'], `${site}: nuevo orden`)
      assert.deepEqual([...types(now)].sort(), [...types(original)].sort(), `${site}: mismos componentes`)
      const pick = page => page.components.find(component => component.type === 'faq')
      assert.deepEqual(pick(now), pick(original), `${site}: el contenido no se toca`)
    }
  } finally {
    await call(`/api/templates/${tour.id}`, { token: admin.token, method: 'PATCH', body: { slots: tour.slots } })
  }
  assert.deepEqual(
    types((await publicPage('illapa-es', '/tours/culturales/cusco-7-dias/')).json),
    types(before.es),
    'orden restaurado',
  )
})

test('la actividad queda registrada y solo la ve el administrador', async () => {
  const { json } = await call('/api/activity?limit=30&sort=-createdAt&depth=0', { token: admin.token })
  const mine = json.docs.filter(entry => entry.user === editor.user.id)
  assert.ok(
    mine.some(
      entry => entry.action === 'publish' && entry.targetCollection === 'pages' && entry.documentId === String(created),
    ),
    'publicación del editor',
  )
  assert.ok(
    mine.some(entry => entry.action === 'update' && entry.targetCollection === 'templates'),
    'cambio de plantilla del editor',
  )
  assert.ok(mine.some(entry => entry.action === 'login'))
  assert.equal(
    (
      await call('/api/activity', {
        token: admin.token,
        method: 'POST',
        body: { action: 'login', targetCollection: 'users' },
      })
    ).status,
    403,
    'nadie escribe actividad a mano',
  )
})

test('la web sirve los tres mercados, cada uno en su idioma', async () => {
  for (const [lang, text] of [
    ['en', 'Explore the wonders'],
    ['es', 'Explore las maravillas'],
    ['pt', 'Explore as maravilhas'],
  ]) {
    const path = webs[lang] + '/'
    const response = await fetch(path)
    const html = await response.text()
    assert.equal(response.status, 200, path)
    assert.match(html, new RegExp(`<html lang="${lang}"`))
    assert.ok(html.includes(text), path)
    assert.match(html, /noindex/, 'sin indexación hasta aprobar dominios')
  }
  const preview = await fetch(`${web}/preview/illapa-es/?id=1&token=x`)
  assert.match(
    preview.headers.get('content-security-policy') ?? '',
    /frame-ancestors http:\/\/localhost:3001/,
    'la vista previa solo la enmarca el CMS',
  )
  assert.equal(preview.headers.get('cache-control'), 'no-store')
  const home = await fetch(web + '/')
  assert.match(
    home.headers.get('content-security-policy') ?? '',
    /frame-ancestors 'none'/,
    'el resto del sitio no se puede enmarcar',
  )
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(
    (await fetch(`${web}/api/revalidate/`, { method: 'POST' })).status,
    404,
    'refrescar la caché exige el secreto',
  )
})

test('SEO técnico: idiomas enlazados, canónica, datos estructurados y sitemap', async () => {
  const page = (await publicPage('illapa-es', '/tours/culturales/cusco-7-dias/')).json
  assert.equal(page.url, `${web}/tours/culturales/cusco-7-dias/`)
  assert.deepEqual(
    page.alternates.map(other => other.locale).sort(),
    ['en', 'pt'],
    'la misma página en los otros dos sitios',
  )
  const html = await (await fetch(`${web}/tours/culturales/cusco-7-dias/`)).text()
  assert.ok(html.includes(`<link rel="canonical" href="${web}/tours/culturales/cusco-7-dias/"`))
  for (const locale of ['en', 'es', 'pt'])
    assert.match(html, new RegExp(`<link rel="alternate" hrefLang="${locale}"`, 'i'), locale)
  const types = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(
    match => JSON.parse(match[1])['@type'],
  )
  assert.deepEqual(types, ['BreadcrumbList', 'TouristTrip', 'FAQPage'])
  const sitemap = await (await fetch(`${web}/sitemap.xml`)).text()
  for (const path of ['/tours/culturales/cusco-7-dias/', '/blog/'])
    assert.ok(sitemap.includes(`${web}${path}</loc>`), path)
  assert.ok(!sitemap.includes('cusco-7-days'), 'cada web lista solo su sitio')
  const site = (await call('/api/public/site?site=illapa-es')).json
  assert.deepEqual(
    site.markets.map(market => market.url).sort(),
    Object.values(webs).sort(),
    'cada sitio conoce la dirección de los demás',
  )
})

test('una categoría se muestra con su portada y el listado de sus páginas, con filtros en la web', async () => {
  const listing = (await publicPage('illapa-es', '/tours/')).json
  assert.equal(listing.template, 'category')
  assert.deepEqual(types(listing), ['hero', 'page-cards'])
  const html = await (await fetch(`${web}/tours/`)).text()
  assert.match(html, /role="search"/)
  assert.match(html, /Salkantay/)
})

test('copiar una página a otro sitio crea un borrador enlazado con la original', async () => {
  const denied = await call(`/api/pages/${created}/copy`, {
    token: editor.token,
    method: 'POST',
    body: { site: sites['illapa-en'] },
  })
  assert.equal(denied.status, 403, 'el editor no copia a un sitio que no es suyo')
  const copy = await call(`/api/pages/${created}/copy`, {
    token: admin.token,
    method: 'POST',
    body: { site: sites['illapa-en'] },
  })
  assert.equal(copy.status, 200, JSON.stringify(copy.json))
  try {
    const doc = (await call(`/api/pages/${copy.json.id}?draft=true&depth=0`, { token: admin.token })).json
    const source = (await call(`/api/pages/${created}?depth=0`, { token: admin.token })).json
    assert.equal(doc.site, sites['illapa-en'])
    assert.equal(doc._status, 'draft')
    assert.equal(doc.translationKey, source.translationKey)
    assert.deepEqual(
      doc.components.map(block => block.blockType),
      source.components.map(block => block.blockType),
    )
    assert.equal(
      doc.components.find(block => block.blockType === 'faq').items.length,
      2,
      'el contenido viaja con la copia',
    )
    assert.equal(
      (
        await call(`/api/pages/${created}/copy`, {
          token: admin.token,
          method: 'POST',
          body: { site: sites['illapa-en'] },
        })
      ).status,
      409,
      'no se copia dos veces',
    )
    assert.equal((await publicPage('illapa-en', doc.path)).status, 404, 'la copia nace como borrador')
  } finally {
    await call(`/api/pages/${copy.json.id}`, { token: admin.token, method: 'DELETE' })
  }
})

test('cambiar la ruta de una página publicada deja una redirección desde la antigua', async () => {
  const moved = await call(`/api/pages/${created}`, {
    token: editor.token,
    method: 'PATCH',
    body: { slug: 'tour-de-prueba-integracion-movido', _status: 'published' },
  })
  assert.equal(moved.status, 200, JSON.stringify(moved.json))
  assert.equal((await publicPage('illapa-es', '/tour-de-prueba-integracion-movido/')).status, 200)
  const old = await publicPage('illapa-es', '/tour-de-prueba-integracion/')
  assert.equal(old.status, 404)
  assert.equal(old.json.redirect, '/tour-de-prueba-integracion-movido/')
  // La web descarta su caché cuando el CMS le avisa, un instante después de publicar.
  const response = await eventually(
    () => fetch(`${web}/tour-de-prueba-integracion/`, { redirect: 'manual' }),
    found => found.status === 308,
    50,
  )
  assert.equal(response.status, 308)
  assert.match(response.headers.get('location') ?? '', /\/tour-de-prueba-integracion-movido\/$/)
  const redirects = (
    await call(`/api/redirects?where[from][equals]=/tour-de-prueba-integracion/&depth=0`, { token: admin.token })
  ).json.docs
  for (const redirect of redirects)
    await call(`/api/redirects/${redirect.id}`, { token: admin.token, method: 'DELETE' })
})

test('otra empresa lee los tours con la clave que le da el administrador, hasta que se anula', async () => {
  const api = process.env.API_URL ?? 'http://localhost:3002'
  const { token } = (await call('/api/platform/token', { token: admin.token })).json
  const ask = (path, bearer, init = {}) =>
    fetch(api + path, {
      ...init,
      headers: { Authorization: `Bearer ${bearer}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    })
  const wanted = { name: 'Agencia de integración', scopes: ['content:read'], sites: ['illapa-es'], test: true }
  const body = JSON.stringify({ ...wanted, rateLimit: 60, expiresInDays: 1 })
  const made = await ask('/v1/keys', token, { method: 'POST', body })
  assert.equal(made.status, 201)
  const { secret, item } = await made.json()
  const { items } = await (await ask('/v1/tours?limit=100', secret)).json()
  assert.ok(items.length && items.every(({ siteId }) => siteId === 'illapa-es'))
  const { item: tour } = await (await ask(`/v1/tours/${items[0].id}`, secret)).json()
  assert.deepEqual([tour.title, tour.url], [items[0].title, items[0].url])
  assert.equal((await ask('/v1/leads', secret)).status, 403, 'sin permiso para leer leads')
  assert.equal((await fetch(`${api}/docs`)).status, 200)
  // El administrador ve lo que se hizo con ella, también lo que no se le permitió.
  const { items: uses } = await (await ask(`/v1/keys/uses?days=1&keyId=${item.id}`, token)).json()
  const count = (action, status) => uses.find(use => use.action === action && use.status === status)?.requests
  assert.deepEqual([count('GET /v1/tours', 200), count('GET /v1/tours/:id', 200)], [1, 1])
  assert.equal(count('GET /v1/leads', 403), 1)
  assert.equal((await ask(`/v1/keys/${item.id}`, token, { method: 'DELETE' })).status, 204)
  assert.equal((await ask('/v1/tours', secret)).status, 401)
})

test('una consulta de la web se guarda en la API y el administrador la lee', async () => {
  const api = process.env.API_URL ?? 'http://localhost:3002'
  const message = `Consulta de integración ${Date.now()}`
  const send = (origin, body) =>
    fetch(`${api}/v1/inquiries`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        'Idempotency-Key': `integracion${Date.now()}${Math.random().toString(36).slice(2)}`,
      },
      body: JSON.stringify(body),
    })
  const inquiry = { siteId: 'illapa-es', name: 'Persona de prueba', email: 'prueba@example.test', message, website: '' }
  assert.equal((await send('https://otro-sitio.example', inquiry)).status, 403, 'solo acepta consultas desde la web')
  assert.equal((await send(web, { ...inquiry, website: 'spam' })).status, 400, 'campo trampa')
  assert.equal((await send(web, { ...inquiry, email: 'no-es-correo' })).status, 400)
  assert.equal((await send(web, inquiry)).status, 202)
  assert.equal((await fetch(`${api}/v1/inquiries`)).status, 403, 'leer exige el token del panel')

  // El panel: el CMS firma un token de minutos para quien tiene la sesión; la API solo atiende a administradores.
  assert.equal((await call('/api/platform/token')).status, 401, 'sin sesión no hay token')
  const tokenOf = async session => (await call('/api/platform/token', { token: session.token })).json.token
  const read = token => fetch(`${api}/v1/inquiries?siteId=illapa-es`, { headers: { Authorization: `Bearer ${token}` } })
  assert.equal((await read(admin.token)).status, 403, 'la sesión del CMS no sirve en la API')
  assert.equal((await read(await tokenOf(editor))).status, 403, 'un editor no lee las consultas')
  const adminToken = await tokenOf(admin)
  const found = (await (await read(adminToken)).json()).items.find(item => item.message === message)
  assert.equal(found?.email, 'prueba@example.test')

  // El navegador del panel borra la consulta en la API: solo se le permite desde el origen del CMS.
  const preflight = origin =>
    fetch(`${api}/v1/inquiries/${found.id}`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'DELETE',
        'Access-Control-Request-Headers': 'authorization',
      },
    })
  const allowed = await preflight(cms)
  assert.equal(allowed.status, 204)
  assert.equal(allowed.headers.get('access-control-allow-origin'), cms)
  assert.match(allowed.headers.get('access-control-allow-headers'), /Authorization/)
  assert.equal((await preflight('https://otro-sitio.example')).headers.get('access-control-allow-origin'), null)
  const remove = token =>
    fetch(`${api}/v1/inquiries/${found.id}`, {
      method: 'DELETE',
      headers: { Origin: cms, Authorization: `Bearer ${token}` },
    })
  assert.equal((await remove(await tokenOf(editor))).status, 403, 'un editor no borra consultas')
  assert.equal((await remove(adminToken)).status, 204)
  assert.equal((await remove(adminToken)).status, 404, 'ya no existe')
})

test('política de publicación: con aprobación obligatoria el editor no publica; el administrador sí', async () => {
  const site = sites['illapa-es']
  assert.equal(
    (await call(`/api/sites/${site}`, { token: editor.token, method: 'PATCH', body: { requireReview: true } })).json.doc
      .requireReview,
    false,
    'el editor no cambia la política',
  )
  await call(`/api/sites/${site}`, { token: admin.token, method: 'PATCH', body: { requireReview: true } })
  let draft
  try {
    draft = (
      await call('/api/pages?draft=true', {
        token: editor.token,
        method: 'POST',
        body: { title: 'Página pendiente de aprobación', site, _status: 'draft' },
      })
    ).json.doc
    const blocked = await call(`/api/pages/${draft.id}`, {
      token: editor.token,
      method: 'PATCH',
      body: { _status: 'published' },
    })
    assert.equal(blocked.status, 403, 'el editor no publica')
    assert.equal((await publicPage('illapa-es', draft.path)).status, 404)
    assert.equal(
      (
        await call(`/api/pages/${draft.id}?draft=true`, {
          token: editor.token,
          method: 'PATCH',
          body: { reviewRequested: true, _status: 'draft' },
        })
      ).status,
      200,
      'la deja lista para revisar',
    )
    const approved = await call(`/api/pages/${draft.id}`, {
      token: admin.token,
      method: 'PATCH',
      body: { _status: 'published' },
    })
    assert.equal(approved.status, 200)
    assert.equal(approved.json.doc.reviewRequested, false, 'al publicarse deja de estar pendiente')
    assert.equal((await publicPage('illapa-es', draft.path)).status, 200)
  } finally {
    await call(`/api/sites/${site}`, { token: admin.token, method: 'PATCH', body: { requireReview: false } })
    if (draft) await call(`/api/pages/${draft.id}`, { token: admin.token, method: 'DELETE' })
  }
})

test('política de plantillas: el administrador puede reservarse su edición', async () => {
  assert.equal(
    (
      await call('/api/globals/settings', {
        token: editor.token,
        method: 'POST',
        body: { editorsCanEditTemplates: false },
      })
    ).status,
    403,
    'las políticas son del administrador',
  )
  await call('/api/globals/settings', { token: admin.token, method: 'POST', body: { editorsCanEditTemplates: false } })
  try {
    assert.equal(
      (
        await call(`/api/templates/${tour.id}`, {
          token: editor.token,
          method: 'PATCH',
          body: { description: 'cambio no permitido' },
        })
      ).status,
      403,
    )
    assert.equal(
      (await call(`/api/templates/${tour.id}?depth=0`, { token: editor.token })).status,
      200,
      'sigue pudiendo leerlas',
    )
  } finally {
    await call('/api/globals/settings', { token: admin.token, method: 'POST', body: { editorsCanEditTemplates: true } })
  }
  assert.equal(
    (
      await call(`/api/templates/${tour.id}`, {
        token: editor.token,
        method: 'PATCH',
        body: { description: tour.description },
      })
    ).status,
    200,
  )
})

test('seguridad: cabeceras del panel, archivos subidos inertes y sin SVG', async () => {
  const panel = await fetch(`${cms}/admin/login`)
  assert.equal(panel.headers.get('x-frame-options'), 'DENY', 'el panel no se puede enmarcar')
  assert.equal(panel.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(
    (
      await call('/api/users', {
        token: admin.token,
        method: 'POST',
        body: { name: 'Clave corta', email: 'corta@example.test', password: 'corta123', role: 'editor' },
      })
    ).status,
    400,
    'contraseñas de 12 caracteres o más',
  )
  const media = (await call('/api/media?limit=1&depth=0', { token: admin.token })).json.docs[0]
  const file = await fetch(new URL(media.url, cms))
  assert.equal(file.status, 200)
  assert.match(
    file.headers.get('content-security-policy') ?? '',
    /default-src 'none'/,
    'un archivo subido nunca ejecuta nada',
  )
  const form = new FormData()
  form.append('_payload', JSON.stringify({ alt: 'svg de prueba' }))
  form.append(
    'file',
    new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/svg+xml' }),
    'prueba.svg',
  )
  const upload = await fetch(`${cms}/api/media`, {
    method: 'POST',
    headers: { Authorization: `JWT ${admin.token}` },
    body: form,
  })
  assert.equal(upload.status, 400, 'no se admite SVG')
})

test('una imagen subida se publica desde su servicio, en WebP y con la dirección de cada mercado', async t => {
  const send = async (path, method, data, file) => {
    const form = new FormData()
    form.append('_payload', JSON.stringify(data))
    if (file) form.append('file', new Blob([file], { type: 'image/png' }), 'prueba.png')
    const headers = { Authorization: `JWT ${editor.token}` }
    const response = await fetch(cms + path, { method, headers, body: form })
    return { status: response.status, doc: (await response.json()).doc }
  }
  const blue = { r: 20, g: 60, b: 90 }
  const photo = await sharp({ create: { width: 900, height: 600, channels: 3, background: blue } })
    .png()
    .toBuffer()
  const data = { alt: 'Inca Trail', altTranslations: { es: 'Camino Inca' }, imageId: 'f'.repeat(16) }
  const { status, doc } = await send('/api/media?depth=0', 'POST', data, photo)
  assert.equal(status, 201)
  if (!doc.imageId) return t.skip('el servicio de imágenes no está activado (IMAGES_PUBLIC_URL)')
  assert.notEqual(doc.imageId, data.imageId, 'el identificador lo pone el servicio, no quien sube')
  assert.equal(doc.urlNames.es, 'camino-inca')
  assert.ok(doc.url.endsWith(`/es/camino-inca-${doc.imageId}-900.webp`), doc.url)
  const served = await fetch(doc.url)
  assert.deepEqual([served.status, served.headers.get('content-type')], [200, 'image/webp'])
  // La misma imagen por el dominio del CMS, de donde la toma Cloudflare.
  const through = await fetch(`${cms}/imagenes${new URL(doc.url).pathname}`)
  assert.deepEqual([through.status, through.headers.get('content-type')], [200, 'image/webp'])
  assert.deepEqual(await through.bytes(), await served.bytes())

  // Un recorte por cada forma de las plantillas; el 3:2 no, porque la foto ya lo es.
  assert.deepEqual([...new Set(doc.variants.map(({ frame }) => frame))], [null, '2x1', '3x4', '1x1'])
  const cut = await fetch(doc.url.replace('-900.', '-3x4-450.'))
  assert.equal((await sharp(Buffer.from(await cut.arrayBuffer())).metadata()).height, 600)
  // «Editar imagen»: otro punto de interés rehace los recortes desde la foto publicada.
  const edits = 'uploadEdits[focalPoint][x]=80&uploadEdits[focalPoint][y]=50'
  const edited = await send(`/api/media/${doc.id}?depth=0&${edits}`, 'PATCH', {})
  assert.deepEqual([edited.status, edited.doc.focalX, edited.doc.width], [200, 80, 900])
  assert.notEqual(edited.doc.imageId, doc.imageId)

  const replaced = (await send(`/api/media/${doc.id}?depth=0`, 'PATCH', {}, photo)).doc
  assert.notEqual(replaced.imageId, doc.imageId)
  assert.equal((await fetch(doc.url)).status, 404, 'la sustituida se retira')
  assert.equal((await fetch(replaced.url)).status, 200)
  assert.equal((await call(`/api/media/${doc.id}`, { token: editor.token, method: 'DELETE' })).status, 200)
  assert.equal((await fetch(replaced.url)).status, 404, 'y la borrada también')
})

test('no se borra lo que otros documentos usan: plantilla, categoría y sitio', async () => {
  const refused = async (path, message) => {
    const response = await call(path, { token: admin.token, method: 'DELETE' })
    assert.equal(response.status, 409, `${path}: ${JSON.stringify(response.json)}`)
    assert.match(response.json.errors[0].message, message)
  }
  await refused(`/api/templates/${tour.id}`, /plantilla|template|modelo/i)
  const category = (
    await call(`/api/categories?where[site][equals]=${sites['illapa-es']}&where[slug][equals]=tours&depth=0`, {
      token: admin.token,
    })
  ).json.docs[0]
  await refused(`/api/categories/${category.id}`, /categor/i)
  await refused(`/api/sites/${sites['illapa-es']}`, /sitio|site/i)
  assert.equal((await publicPage('illapa-es', '/tours/culturales/cusco-7-dias/')).status, 200, 'nada se borró')
})

test('renombrar una categoría mueve sus páginas y deja redirecciones', async () => {
  const site = sites['illapa-es']
  const find = async slug =>
    (
      await call(`/api/categories?where[site][equals]=${site}&where[slug][equals]=${slug}&depth=0`, {
        token: admin.token,
      })
    ).json.docs[0]
  const category = await find('culturales')
  const rename = slug => call(`/api/categories/${category.id}`, { token: admin.token, method: 'PATCH', body: { slug } })
  try {
    assert.equal((await rename('cultura-viva')).status, 200)
    const moved = await publicPage('illapa-es', '/tours/cultura-viva/cusco-7-dias/')
    assert.equal(moved.status, 200, 'la página responde en la ruta nueva')
    const old = await publicPage('illapa-es', '/tours/culturales/cusco-7-dias/')
    assert.equal(old.status, 404)
    assert.equal(old.json.redirect, '/tours/cultura-viva/cusco-7-dias/', 'la ruta antigua redirige')
  } finally {
    assert.equal((await rename('culturales')).status, 200)
    assert.equal((await publicPage('illapa-es', '/tours/culturales/cusco-7-dias/')).status, 200, 'vuelve a su ruta')
    // Redirecciones de ida y vuelta creadas por esta prueba.
    const redirects = (
      await call(`/api/redirects?where[site][equals]=${site}&where[from][contains]=cusco-7-dias&depth=0`, {
        token: admin.token,
      })
    ).json.docs
    for (const redirect of redirects)
      await call(`/api/redirects/${redirect.id}`, { token: admin.token, method: 'DELETE' })
  }
})

test('límite de peticiones en la lectura pública, por origen', async () => {
  // Un origen distinto en cada ejecución: la ventana del límite dura un minuto.
  const headers = { 'X-Forwarded-For': `203.0.113.${1 + Math.floor(Math.random() * 250)}` }
  const statuses = []
  for (let batch = 0; batch < 13; batch++) {
    statuses.push(
      ...(await Promise.all(
        Array.from({ length: 50 }, () =>
          fetch(`${cms}/api/public/site?site=illapa-es`, { headers }).then(r => r.status),
        ),
      )),
    )
  }
  assert.ok(
    statuses.slice(0, 500).every(status => status === 200),
    'el uso normal no se limita',
  )
  assert.ok(statuses.includes(429), 'pasado el cupo por minuto responde 429')
  assert.equal((await call('/api/public/site?site=illapa-es')).status, 200, 'otro origen no se ve afectado')
})

test('intentos de acceso: tope por visitante al entrar y al pedir una contraseña nueva', async () => {
  const attempt = (path, ip, body) =>
    fetch(cms + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify(body),
    }).then(response => response.status)
  const nobody = { email: 'nadie@example.invalid', password: 'no-es-la-contraseña' }
  // Pedir una contraseña nueva envía un correo: 5 por hora y visitante.
  const forgot = []
  for (let index = 0; index < 6; index++)
    forgot.push(await attempt('/api/users/forgot-password', '203.0.113.50', { email: nobody.email }))
  assert.deepEqual(forgot, [200, 200, 200, 200, 200, 429])
  assert.equal(await attempt('/api/users/forgot-password', '203.0.113.51', { email: nobody.email }), 200)
  // Entrar: 20 intentos cada 10 minutos por visitante, sea cual sea la cuenta.
  const logins = []
  for (let index = 0; index < 21; index++) logins.push(await attempt('/api/users/login', '203.0.113.52', nobody))
  assert.ok(
    logins.slice(0, 20).every(status => status === 401),
    logins.join(' '),
  )
  assert.equal(logins[20], 429)
  assert.equal(await attempt('/api/users/login', '203.0.113.53', credentials('EDITOR')), 200, 'otro visitante entra')
})

test('asistente: actúa con un permiso de minutos que solo abre sus rutas, solo guarda borradores y muere con la sesión', async () => {
  const api = process.env.API_URL ?? 'http://localhost:3002'
  const session = await login('EDITOR')
  const claimsOf = token => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
  assert.equal((await call('/api/platform/token?scope=assistant')).status, 401, 'sin sesión no hay permiso')
  const plain = (await call('/api/platform/token', { token: session.token })).json.token
  assert.equal(claimsOf(plain).cms, undefined, 'el token de consultas y hojas no lleva el permiso')
  const scoped = (await call('/api/platform/token?scope=assistant', { token: session.token })).json.token
  const permit = claimsOf(scoped).cms
  assert.equal(typeof permit, 'string')
  assert.notEqual(permit, session.token, 'el permiso no es la sesión')
  assert.ok(claimsOf(permit).exp - Date.now() / 1000 <= 600, 'dura diez minutos como mucho')
  const as = (path, init) => call(path, { token: permit, ...init })

  const page = await call('/api/pages', {
    token: session.token,
    method: 'POST',
    body: { title: 'Borrador para el asistente', site: sites['illapa-es'], _status: 'draft' },
  })
  assert.equal(page.status, 201, JSON.stringify(page.json))
  const id = page.json.doc.id
  try {
    // Las rutas del asistente, con los permisos de esa persona.
    assert.equal((await as('/api/users/me')).json.user.id, session.user.id)
    const mine = await as('/api/pages?draft=true&depth=0&limit=200&select[site]=true')
    assert.equal(mine.status, 200)
    assert.ok(mine.json.docs.length > 0)
    const own = new Set(session.user.sites.map(site => (typeof site === 'object' ? site.id : site)))
    assert.ok(
      mine.json.docs.every(doc => own.has(doc.site)),
      'solo ve las páginas de sus sitios',
    )
    assert.equal((await as(`/api/pages/${id}?draft=true&depth=0`)).json.title, 'Borrador para el asistente')
    assert.ok((await as('/api/assistant/schema')).json.page.length > 0)
    const saved = await as(`/api/pages/${id}?draft=true&depth=0`, {
      method: 'PATCH',
      body: { title: 'Borrador mejorado por el asistente', _status: 'draft' },
    })
    assert.equal(saved.status, 200, JSON.stringify(saved.json))
    assert.equal(saved.json.doc._status, 'draft')

    // Crea borradores, solo en los sitios de esa persona.
    const options = (await as('/api/assistant/options')).json
    assert.deepEqual(new Set(options.sites.map(site => site.id)), own)
    assert.ok(options.templates.length > 0 && options.categories.every(category => own.has(category.site)))
    const draft = { title: `Creada por el asistente ${Date.now()}`, site: sites['illapa-es'] }
    const made = await as('/api/pages?draft=true&depth=0', { method: 'POST', body: draft })
    assert.equal(made.status, 201, JSON.stringify(made.json))
    assert.equal(made.json.doc._status, 'draft')
    await call(`/api/pages/${made.json.doc.id}`, { token: session.token, method: 'DELETE' })
    const foreign = { ...draft, site: sites['illapa-en'] }
    assert.equal((await as('/api/pages?draft=true', { method: 'POST', body: foreign })).status, 403, 'sitio ajeno')
    const live = { ...draft, title: `${draft.title} (2)`, _status: 'published' }
    const asked = await as('/api/pages?draft=true&depth=0', { method: 'POST', body: live })
    assert.equal(asked.json.doc._status, 'draft', 'aunque pida publicarla, nace como borrador')
    await call(`/api/pages/${asked.json.doc.id}`, { token: session.token, method: 'DELETE' })

    // Copiar a otro sitio lo hace una persona: también una página publicada, que sigue igual.
    const source = await call('/api/pages', {
      token: admin.token,
      method: 'POST',
      body: { title: `Para copiar ${Date.now()}`, site: sites['illapa-es'], _status: 'published' },
    })
    assert.equal(source.status, 201, JSON.stringify(source.json))
    const sourceId = source.json.doc.id
    // Con un borrador pendiente: copiarla no debe publicarlo ni quitar de la web lo publicado.
    await call(`/api/pages/${sourceId}?draft=true`, {
      token: admin.token,
      method: 'PATCH',
      body: { excerpt: 'pendiente', _status: 'draft' },
    })
    const copied = await call(`/api/pages/${sourceId}/copy`, {
      token: admin.token,
      method: 'POST',
      body: { site: sites['illapa-en'] },
    })
    try {
      assert.equal(copied.status, 200, JSON.stringify(copied.json))
      const copy = (await call(`/api/pages/${copied.json.id}?draft=true&depth=0`, { token: admin.token })).json
      assert.deepEqual([copy._status, copy.site], ['draft', sites['illapa-en']])
      const renamed = await call(`/api/pages/${copied.json.id}?draft=true&depth=0`, {
        token: admin.token,
        method: 'PATCH',
        body: { title: `Copied page ${copied.json.id}`, slug: '', _status: 'draft' },
      })
      assert.equal(renamed.json.doc.path, `/copied-page-${copied.json.id}/`, 'la dirección sale del título nuevo')
      const original = (await call(`/api/pages/${sourceId}?depth=0`, { token: admin.token })).json
      assert.deepEqual([original._status, original.translationKey], ['published', copy.translationKey])
      assert.notEqual(original.excerpt, 'pendiente')
    } finally {
      for (const page of [sourceId, copied.json?.id].filter(Boolean))
        await call(`/api/pages/${page}`, { token: admin.token, method: 'DELETE' })
    }

    // Todo lo demás, cerrado: publicar, borrar, otras colecciones, renovar el permiso.
    const publish = await as(`/api/pages/${id}?draft=true`, { method: 'PATCH', body: { _status: 'published' } })
    assert.equal(publish.status, 403, 'el asistente no publica')
    const refused = [
      [`/api/pages/${id}`, { method: 'PATCH', body: { title: 'x' } }],
      [`/api/pages/${id}`, { method: 'DELETE' }],
      [`/api/pages/${id}/copy`, { method: 'POST', body: { site: sites['illapa-es'] } }],
      ['/api/pages', { method: 'POST', body: { title: 'x', site: sites['illapa-es'] } }],
      ['/api/pages/versions', {}],
      ['/api/users', {}],
      [`/api/users/${session.user.id}`, {}],
      ['/api/sites', {}],
      ['/api/templates', {}],
      ['/api/redirects', {}],
      ['/api/globals/settings', {}],
      ['/api/platform/token', {}],
      ['/api/platform/token?scope=assistant', {}],
    ]
    for (const [path, init] of refused)
      assert.ok([401, 403].includes((await as(path, init)).status), `${init.method ?? 'GET'} ${path}`)
    const still = await call(`/api/pages/${id}?draft=true&depth=0`, { token: session.token })
    assert.deepEqual([still.json.title, still.json._status], ['Borrador mejorado por el asistente', 'draft'])

    // En la API: el asistente pide el token con el permiso; el de consultas y hojas no sirve.
    const ask = (path, token) => fetch(`${api}${path}`, { headers: { Authorization: `Bearer ${token}` } })
    assert.equal((await fetch(`${api}/v1/assistant/status`)).status, 403)
    assert.equal((await ask('/v1/assistant/conversations', plain)).status, 403)
    assert.equal((await ask('/v1/assistant/conversations', session.token)).status, 403, 'la sesión no sirve en la API')
    const { enabled } = await (await ask('/v1/assistant/status', scoped)).json()
    const listed = await ask('/v1/assistant/conversations', scoped)
    if (enabled) assert.ok(Array.isArray((await listed.json()).conversations))
    else assert.deepEqual([listed.status, await listed.json()], [503, { code: 'assistant_off' }])

    // Al cerrar sesión, el permiso deja de valer aunque no haya caducado.
    assert.equal((await call('/api/users/logout', { token: session.token, method: 'POST' })).status, 200)
    assert.equal((await as('/api/users/me')).json.user, null)
    assert.ok([401, 403].includes((await as(`/api/pages/${id}?draft=true`)).status))
  } finally {
    await call(`/api/pages/${id}`, { token: admin.token, method: 'DELETE' })
  }
})

test('reseñas: el CMS guarda solo de qué lugar son, la web no las lleva en su HTML y la API las cierra a buscadores', async () => {
  const api = process.env.API_URL ?? 'http://localhost:3002'
  const page = await call('/api/pages', {
    token: editor.token,
    method: 'POST',
    body: {
      title: 'Opiniones de prueba',
      site: sites['illapa-es'],
      components: [
        { blockType: 'reviews', heading: 'Lo que dicen', source: 'tripadvisor', place: '123456', count: 3 },
        { blockType: 'reviews', source: 'google', place: 'no es un identificador' },
      ],
      _status: 'published',
    },
  })
  assert.equal(page.status, 201, JSON.stringify(page.json))
  try {
    const path = page.json.doc.path
    const published = (await publicPage('illapa-es', path)).json
    assert.deepEqual(
      published.components.map(component => ({ ...component, id: undefined })),
      [{ id: undefined, type: 'reviews', heading: 'Lo que dicen', source: 'tripadvisor', place: '123456', count: 3 }],
      'solo la configuración, y solo con un identificador válido',
    )

    const html = await eventually(
      () => fetch(web + path).then(response => response.text()),
      text => text.includes('block-reviews'),
    )
    assert.match(html, /block-reviews/, 'la página reserva el recuadro')
    assert.match(html, /reviews--waiting/, 'pero sin reseñas: las pide el navegador')
    assert.doesNotMatch(html, /reviews__item/)

    const robots = await fetch(`${api}/robots.txt`)
    assert.equal(robots.status, 200)
    assert.equal(await robots.text(), 'User-agent: *\nDisallow: /\n')

    const read = origin =>
      fetch(`${api}/v1/reviews?source=tripadvisor&place=123456&language=es&count=3`, {
        headers: origin ? { Origin: origin } : {},
      })
    for (const origin of [null, 'https://otro-sitio.example']) {
      const denied = await read(origin)
      assert.equal(denied.status, 403)
      assert.deepEqual(await denied.json(), { code: 'origin_denied' })
      assert.equal(denied.headers.get('access-control-allow-origin'), null)
    }
    const allowed = await read(web)
    assert.equal(allowed.headers.get('access-control-allow-origin'), web)
    assert.equal(allowed.headers.get('x-robots-tag'), 'noindex, nofollow')
    assert.equal(allowed.headers.get('cache-control'), 'no-store')
    // Sin clave de la fuente (como en el CI) están apagadas; con ella, responden con la forma del contrato.
    const body = await allowed.json()
    if (allowed.status === 503) assert.deepEqual(body, { code: 'reviews_off' })
    else {
      assert.equal(allowed.status, 200)
      assert.deepEqual([body.version, body.source, body.order], ['1', 'tripadvisor', 'recent'])
    }
  } finally {
    await call(`/api/pages/${page.json.doc.id}`, { token: admin.token, method: 'DELETE' })
  }
})

test('papelera: una página borrada deja de ser pública y se puede restaurar', async () => {
  const path = '/tours/culturales/cusco-7-dias/'
  const page = (
    await call(`/api/pages?where[site][equals]=${sites['illapa-es']}&where[path][equals]=${path}&depth=0`, {
      token: editor.token,
    })
  ).json.docs[0]
  const move = deletedAt =>
    call(`/api/pages/${page.id}?trash=true`, { token: editor.token, method: 'PATCH', body: { deletedAt } })
  try {
    assert.equal((await move(new Date().toISOString())).status, 200)
    assert.equal((await publicPage('illapa-es', path)).status, 404, 'en la papelera no es pública')
    const listed = await call(`/api/pages?where[id][equals]=${page.id}&depth=0`, { token: editor.token })
    assert.equal(listed.json.docs.length, 0, 'ni aparece en los listados')
    const trashed = await call(`/api/pages?trash=true&where[id][equals]=${page.id}&depth=0`, { token: editor.token })
    assert.equal(trashed.json.docs.length, 1, 'pero sigue en la papelera')
  } finally {
    assert.equal((await move(null)).status, 200)
    assert.equal((await publicPage('illapa-es', path)).status, 200, 'restaurada, vuelve a ser pública')
  }
})

test('biblioteca de medios: los archivos son públicos, el listado no, y cada imagen la mantiene quien la subió', async () => {
  const anonymous = await call('/api/media?limit=1')
  assert.ok(anonymous.status === 403 || anonymous.json.docs.length === 0, 'sin sesión no se lista la biblioteca')
  const image = (await call('/api/media?limit=1&depth=0', { token: editor.token })).json.docs[0]
  assert.equal((await fetch(new URL(image.url, cms))).status, 200, 'el archivo sí se sirve')
  // La imagen sembrada no la subió el editor: no puede cambiarla ni borrarla.
  const edit = await call(`/api/media/${image.id}`, { token: editor.token, method: 'PATCH', body: { alt: 'Cambiada' } })
  assert.equal(edit.status, 403)
  assert.equal((await call(`/api/media/${image.id}`, { token: editor.token, method: 'DELETE' })).status, 403)
})

test('verificación en dos pasos: una vez activa, la contraseña sola no basta', async () => {
  const account = { email: 'dos.pasos@example.test', password: 'clave-larga-de-prueba-2fa' }
  const leftovers = await call(`/api/users?where[email][equals]=${account.email}&depth=0`, { token: admin.token })
  for (const user of leftovers.json.docs) await call(`/api/users/${user.id}`, { token: admin.token, method: 'DELETE' })
  const created = await call('/api/users', {
    token: admin.token,
    method: 'POST',
    body: { ...account, name: 'Dos pasos', role: 'editor', sites: [sites['illapa-es']] },
  })
  assert.equal(created.status, 201, JSON.stringify(created.json))
  const id = created.json.doc.id
  const signIn = code =>
    fetch(`${cms}/api/users/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(code ? { 'X-TOTP': code } : {}) },
      body: JSON.stringify(account),
    })
  try {
    const session = await (await signIn()).json()
    assert.ok(session.token, 'sin dos pasos entra con su contraseña')
    const post = (path, body) => call(path, { token: session.token, method: 'POST', body: body ?? {} })

    const setup = await post('/api/users/totp/setup')
    assert.equal(setup.status, 200)
    assert.match(setup.json.secret, /^[A-Z2-7]{32}$/)
    assert.match(setup.json.uri, /^otpauth:\/\/totp\//)
    assert.equal(
      (await post('/api/users/totp/enable', { code: '000000' })).status,
      400,
      'con un código falso no se activa',
    )
    assert.equal((await signIn()).status, 200, 'y mientras no se confirme, no se exige')
    assert.equal((await post('/api/users/totp/enable', { code: totp(setup.json.secret) })).status, 200)

    const me = await call(`/api/users/${id}?depth=0`, { token: admin.token })
    assert.equal(me.json.totpEnabled, true)
    assert.equal(me.json.totpSecret, undefined, 'la clave nunca sale por la API')
    assert.equal(
      (await call(`/api/users/${id}`, { token: session.token, method: 'PATCH', body: { totpEnabled: false } })).json.doc
        .totpEnabled,
      true,
      'no se desactiva editando el campo',
    )

    assert.equal((await signIn()).status, 401, 'la contraseña sola ya no basta')
    assert.equal((await signIn('000000')).status, 401)
    const second = await signIn(totp(setup.json.secret))
    assert.equal(second.status, 200, 'con el código, entra')
    const token = (await second.json()).token

    // Otro editor no puede restablecerla; un administrador sí (teléfono perdido).
    assert.equal(
      (await call(`/api/users/${id}/totp/reset`, { token: editor.token, method: 'POST', body: {} })).status,
      403,
    )
    const off = await call('/api/users/totp/disable', { token, method: 'POST', body: { code: '000000' } })
    assert.equal(off.status, 400, 'desactivarla exige un código válido')
    assert.equal(
      (await call(`/api/users/${id}/totp/reset`, { token: admin.token, method: 'POST', body: {} })).status,
      200,
    )
    assert.equal((await signIn()).status, 200, 'restablecida, vuelve a entrar con su contraseña')
  } finally {
    await call(`/api/users/${id}`, { token: admin.token, method: 'DELETE' })
  }
})

test('jerarquía: solo el principal toca a otros administradores, y a él nadie lo elimina', async () => {
  const password = 'clave-larga-de-prueba-jerarquia'
  const people = {
    second: 'segundo.admin@example.test',
    third: 'tercer.admin@example.test',
    ed: 'otro.editor@example.test',
  }
  const emails = Object.values(people).join(',')
  const clean = async () => {
    const { json } = await call(`/api/users?where[email][in]=${emails}&depth=0`, { token: admin.token })
    for (const user of json.docs) await call(`/api/users/${user.id}`, { token: admin.token, method: 'DELETE' })
  }
  const create = (token, email, role, more = {}) =>
    call('/api/users', { token, method: 'POST', body: { name: email, email, password, role, ...more } })
  const users = (token, method, id, body) => call(`/api/users/${id}`, { token, method, body })
  await clean()
  try {
    assert.equal((await users(admin.token, 'GET', admin.user.id)).json.principal, true, 'la primera cuenta lo es')
    const second = (await create(admin.token, people.second, 'admin', { principal: true })).json.doc
    assert.equal(second.principal, false, 'no se concede al crear')
    const { token } = (await call('/api/users/login', { method: 'POST', body: { email: people.second, password } }))
      .json

    // Un administrador normal da de alta a cualquiera, pero solo gestiona a los editores.
    const third = (await create(token, people.third, 'admin')).json.doc
    const ed = (await create(token, people.ed, 'editor')).json.doc
    assert.ok(third.id && ed.id)
    for (const target of [admin.user.id, third.id]) {
      assert.equal((await users(token, 'DELETE', target)).status, 403, 'no elimina administradores')
      assert.equal((await users(token, 'PATCH', target, { password: 'otra-clave-muy-larga' })).status, 403)
      assert.equal((await users(token, 'PATCH', target, { role: 'editor' })).status, 403)
      assert.equal((await call(`/api/users/${target}/totp/reset`, { token, method: 'POST', body: {} })).status, 403)
    }
    const many = await call(`/api/users?where[role][equals]=admin`, { token, method: 'DELETE' })
    assert.equal((many.json?.docs ?? []).length, 0, 'tampoco en bloque')
    await users(token, 'PATCH', second.id, { principal: true })
    assert.equal((await users(admin.token, 'GET', second.id)).json.principal, false, 'nadie se nombra a sí mismo')
    assert.equal((await users(token, 'PATCH', second.id, { name: 'Segundo' })).status, 200, 'su propia ficha sí')
    assert.equal((await users(token, 'PATCH', ed.id, { name: 'Editado' })).status, 200)
    assert.equal((await users(token, 'DELETE', ed.id)).status, 200, 'elimina editores')
    assert.equal((await users(admin.token, 'DELETE', third.id)).status, 200, 'el principal elimina administradores')
  } finally {
    await clean()
  }
})

test('áreas: el jefe gestiona a los editores de la suya, y nada fuera de ella', async () => {
  const password = 'clave-larga-de-prueba-areas'
  const mail = name => `${name}.area@example.test`
  const people = ['jefa', 'jefe2', 'ana', 'intruso', 'ajeno', 'admin2'].map(mail)
  const names = ['Prueba Marketing', 'Prueba Ventas']
  const { token } = admin
  const users = (as, method, id, body) => call(`/api/users/${id}?depth=0`, { token: as, method, body })
  const add = (as, name, more = {}) =>
    call('/api/users?depth=0', { token: as, method: 'POST', body: { name, email: mail(name), password, ...more } })
  const enter = async name =>
    (await call('/api/users/login', { method: 'POST', body: { email: mail(name), password } })).json.token
  const clean = async () => {
    for (const [collection, where] of [
      ['users', `where[email][in]=${people}`],
      ['areas', `where[name][in]=${encodeURIComponent(names)}`],
    ])
      for (const { id } of (await call(`/api/${collection}?${where}&depth=0&limit=50`, { token })).json.docs)
        await call(`/api/${collection}/${id}`, { token, method: 'DELETE' })
  }
  await clean()
  try {
    const [es, pt, en] = [sites['illapa-es'], sites['illapa-pt'], sites['illapa-en']]
    const area = async (name, list) =>
      (await call('/api/areas?depth=0', { token, method: 'POST', body: { name, sites: list } })).json.doc
    const marketing = await area(names[0], [es, pt])
    const sales = await area(names[1], [en])
    assert.ok(marketing.id && sales.id)

    // El administrador nombra a los jefes: hace falta un área, y trabajan en todos sus sitios.
    assert.equal((await add(token, 'jefa', { role: 'lead' })).status, 400, 'un jefe sin área')
    const jefa = (await add(token, 'jefa', { role: 'lead', area: marketing.id, sites: [en] })).json.doc
    assert.deepEqual(jefa.sites, [es, pt])
    const jefe2 = (await add(token, 'jefe2', { role: 'lead', area: marketing.id })).json.doc
    const ajeno = (await add(token, 'ajeno', { role: 'editor', area: sales.id })).json.doc
    const admin2 = (await add(token, 'admin2', { role: 'admin', area: marketing.id })).json.doc
    assert.equal(admin2.area ?? null, null, 'un administrador global no es de ningún área')
    const lead = await enter('jefa')

    // Lo que da de alta es un editor de su área, pida lo que pida.
    const ana = (await add(lead, 'ana')).json.doc
    assert.deepEqual([ana.role, ana.area, ana.sites], ['editor', marketing.id, [es, pt]])
    const sneaky = (await add(lead, 'intruso', { role: 'admin', principal: true, area: sales.id, sites: [en, pt] }))
      .json.doc
    assert.deepEqual([sneaky.role, sneaky.principal, sneaky.area, sneaky.sites], ['editor', false, marketing.id, [pt]])

    // Ve a las personas de su área y a nadie más.
    const seen = (await call('/api/users?depth=0&limit=100', { token: lead })).json.docs.map(({ id }) => id)
    assert.deepEqual(seen.sort(), [jefa.id, jefe2.id, ana.id, sneaky.id].sort())

    // Gestiona a sus editores; a otros jefes, a otras áreas y a los administradores, no.
    assert.equal((await users(lead, 'PATCH', ana.id, { name: 'Ana María' })).status, 200)
    const raised = (await users(lead, 'PATCH', ana.id, { role: 'admin', area: sales.id, sites: [en] })).json.doc
    assert.deepEqual([raised.role, raised.area, raised.sites], ['editor', marketing.id, [es, pt]])
    for (const { id } of [jefe2, ajeno, admin2, admin.user]) {
      assert.ok([403, 404].includes((await users(lead, 'PATCH', id, { name: 'x' })).status))
      assert.ok([403, 404].includes((await users(lead, 'DELETE', id)).status))
      assert.equal((await call(`/api/users/${id}/totp/reset`, { token: lead, method: 'POST', body: {} })).status, 403)
    }
    assert.equal((await call(`/api/users/${ana.id}/totp/reset`, { token: lead, method: 'POST', body: {} })).status, 200)
    const self = (await users(lead, 'PATCH', jefa.id, { role: 'admin', area: sales.id, sites: [en] })).json.doc
    assert.deepEqual([self.role, self.area, self.sites], ['lead', marketing.id, [es, pt]], 'ni se asciende a sí misma')

    // No es administradora global: ni áreas, ni sitios nuevos, ni actividad de los demás.
    assert.equal(
      (await call(`/api/areas/${marketing.id}`, { token: lead, method: 'PATCH', body: { name: 'x' } })).status,
      403,
    )
    assert.equal(
      (await call('/api/areas', { token: lead, method: 'POST', body: { name: 'x', sites: [en] } })).status,
      403,
    )
    assert.equal((await call('/api/areas', { token: lead })).json.docs.length, 1)
    assert.equal((await call('/api/activity', { token: lead })).status, 403)
    assert.equal((await call('/api/sites?limit=50', { token: lead })).json.docs.length, 2)
    const worker = await enter('ana')
    assert.equal((await add(worker, 'x')).status, 403, 'un editor no añade a nadie')
    assert.deepEqual(
      (await call('/api/users', { token: worker })).json.docs.map(({ id }) => id),
      [ana.id],
    )

    // Quitarle un sitio al área se lo quita a su gente; con personas dentro no se puede borrar.
    await call(`/api/areas/${marketing.id}`, { token, method: 'PATCH', body: { sites: [es] } })
    for (const { id } of [jefa, ana, sneaky]) assert.deepEqual((await users(token, 'GET', id)).json.sites, [es])
    assert.equal((await call(`/api/areas/${marketing.id}`, { token, method: 'DELETE' })).status, 409)

    // Al bajar de jefa a editora deja de gestionar, también con la sesión ya abierta.
    assert.equal((await users(token, 'PATCH', jefa.id, { role: 'editor' })).status, 200)
    assert.equal((await users(lead, 'PATCH', ana.id, { name: 'x' })).status, 403)
    assert.equal((await users(admin.token, 'DELETE', jefe2.id)).status, 200)
  } finally {
    await clean()
  }
})

test('arquitectura por destinos: la página pilar reúne sola lo que se relaciona con ella', async () => {
  const hub = (await publicPage('illapa-es', '/destinos/cusco/')).json
  assert.equal(hub.template, 'destination', 'la portada de la categoría ocupa su dirección')
  const cards = hub.components.filter(component => component.type === 'page-cards')
  const paths = cards.map(component => component.items.map(item => item.path))
  // Vale con la siembra de ejemplo y con un sitio ya cargado de contenido real.
  assert.ok(paths[0].length > 0 && paths[0].every(path => path.startsWith('/tours/')), 'tours con el tema Cusco')
  assert.ok(
    paths[1].includes('/destinos/cusco/sacsayhuaman/') && paths[1].every(path => path.startsWith('/destinos/cusco/')),
    'atractivos de la categoría',
  )
  assert.ok(
    paths[2].length >= 2 && paths[2].every(path => !path.startsWith('/tours/') && !paths[1].includes(path)),
    'guías con el tema Cusco, sin tours ni atractivos',
  )
  assert.ok(
    paths.flat().every(path => path !== '/destinos/cusco/'),
    'nunca se enlaza a sí misma',
  )

  // Un tour nuevo con el tema Cusco aparece en la página pilar sin editarla; al borrarlo, desaparece.
  const cusco = (
    await call(
      `/api/categories?where[site][equals]=${sites['illapa-es']}&where[path][equals]=/destinos/cusco/&depth=0`,
      {
        token: admin.token,
      },
    )
  ).json.docs[0]
  const fresh = await call('/api/pages', {
    token: editor.token,
    method: 'POST',
    body: {
      title: 'Tour enlazado de prueba',
      site: sites['illapa-es'],
      template: tour.id,
      topics: [cusco.id],
      _status: 'published',
    },
  })
  assert.equal(fresh.status, 201, JSON.stringify(fresh.json))
  try {
    const listed = (await publicPage('illapa-es', '/destinos/cusco/')).json.components.find(
      c => c.type === 'page-cards',
    )
    assert.ok(listed.items.some(item => item.path === '/tour-enlazado-de-prueba/'))
    const own = (await publicPage('illapa-es', '/tour-enlazado-de-prueba/')).json
    assert.deepEqual(own.topics, [{ title: 'Cusco', path: '/destinos/cusco/' }], 'y enlaza de vuelta a su destino')
  } finally {
    await call(`/api/pages/${fresh.json.doc.id}`, { token: admin.token, method: 'DELETE' })
  }

  // El listado de una categoría incluye también las páginas que la llevan como tema.
  const topic = await call('/api/categories', {
    token: admin.token,
    method: 'POST',
    body: { title: 'Tema de prueba', site: sites['illapa-es'] },
  })
  const tagged = await call('/api/pages', {
    token: editor.token,
    method: 'POST',
    body: {
      title: 'Guía con tema de prueba',
      site: sites['illapa-es'],
      topics: [topic.json.doc.id],
      _status: 'published',
    },
  })
  try {
    const listing = (await publicPage('illapa-es', '/tema-de-prueba/')).json
    assert.deepEqual(
      listing.components.find(c => c.type === 'page-cards').items.map(item => item.path),
      ['/guia-con-tema-de-prueba/'],
      'la página aparece en el listado de su tema sin cambiar de dirección',
    )
    const tours = (await publicPage('illapa-es', '/tours/')).json.components.find(c => c.type === 'page-cards')
    assert.ok(!tours.items.some(item => item.path === '/guia-con-tema-de-prueba/'), 'y no se cuela en otros listados')
  } finally {
    await call(`/api/pages/${tagged.json.doc.id}`, { token: admin.token, method: 'DELETE' })
    await call(`/api/categories/${topic.json.doc.id}`, { token: admin.token, method: 'DELETE' })
  }

  const html = await (await fetch(`${web}/destinos/cusco/sacsayhuaman/`)).text()
  for (const type of ['TouristAttraction', 'GeoCoordinates', 'Article', 'Person', 'FAQPage']) {
    assert.match(html, new RegExp(`"@type":"${type}"`), type)
  }
  assert.match(html, /hrefLang="x-default"/i)
  assert.match(html, /Jhosep/, 'el autor se muestra en la página')
})

test('carga en bloque de redirecciones: direcciones heredadas, también hacia otro dominio', async () => {
  const text = [
    'origen,destino',
    'https://old.example/Ruta-Vieja-De-Prueba/, https://es.example.org/guia/nueva/',
    '/wp-content/uploads/2022/04/prueba-reglamento.pdf,/tours/',
    '/linea-mala/',
    '/bucle-prueba-a/,/bucle-prueba-b/',
    '/bucle-prueba-b/,/bucle-prueba-a/',
  ].join('\n')
  const load = token =>
    call('/api/redirects/import', { token, method: 'POST', body: { site: sites['illapa-es'], text } })
  const done = await load(admin.token)
  assert.equal(done.status, 200, JSON.stringify(done.json))
  assert.deepEqual(
    [done.json.created, done.json.updated, done.json.rejected.map(item => item.line)],
    [2, 0, [4]],
    'la cabecera se ignora y la línea incompleta se devuelve',
  )
  assert.deepEqual(done.json.loops, [5, 6], 'un bucle no se carga')
  try {
    assert.deepEqual([(await load(admin.token)).json.created, (await load(admin.token)).json.unchanged], [0, 2])
    assert.equal(
      (
        await call('/api/redirects/import', {
          token: editor.token,
          method: 'POST',
          body: { site: sites['illapa-en'], text },
        })
      ).status,
      403,
      'un editor no carga redirecciones en un sitio ajeno',
    )
    const moved = async path => {
      const response = await eventually(
        () => fetch(`${web}${path}`, { redirect: 'manual' }),
        found => found.status === 308,
      )
      return [response.status, response.headers.get('location')]
    }
    assert.deepEqual(await moved('/Ruta-Vieja-De-Prueba/'), [308, 'https://es.example.org/guia/nueva/'])
    const [status, location] = await moved('/wp-content/uploads/2022/04/prueba-reglamento.pdf')
    assert.equal(status, 308)
    assert.match(location, /\/tours\/$/, 'un PDF del sitio anterior lleva a su página nueva')
  } finally {
    const created = (
      await call(`/api/redirects?where[site][equals]=${sites['illapa-es']}&where[from][like]=prueba&depth=0`, {
        token: admin.token,
      })
    ).json.docs
    for (const redirect of created)
      await call(`/api/redirects/${redirect.id}`, { token: admin.token, method: 'DELETE' })
  }
})

test('listados paginados: cada página del listado tiene su dirección y su canónica', async () => {
  const site = sites['illapa-es']
  const category = await call('/api/categories', {
    token: admin.token,
    method: 'POST',
    body: { title: 'Paginación de prueba', site },
  })
  assert.equal(category.status, 201, JSON.stringify(category.json))
  const created = []
  try {
    for (let index = 1; index <= 26; index++) {
      const page = await call('/api/pages', {
        token: admin.token,
        method: 'POST',
        body: { title: `Página de prueba ${index}`, site, category: category.json.doc.id, _status: 'published' },
      })
      assert.equal(page.status, 201)
      created.push(page.json.doc.id)
    }
    const path = '/paginacion-de-prueba/'
    const first = (await publicPage('illapa-es', path)).json
    const cards = page => page.components.find(component => component.type === 'page-cards').items
    assert.deepEqual([cards(first).length, first.pagination], [24, { page: 1, totalPages: 2 }])
    const second = (await call(`/api/public/page?site=illapa-es&path=${encodeURIComponent(path)}&page=2`)).json
    assert.equal(cards(second).length, 2)
    assert.match(second.url, /\/paginacion-de-prueba\/\?page=2$/)
    assert.equal((await call(`/api/public/page?site=illapa-es&path=${encodeURIComponent(path)}&page=3`)).status, 404)

    const html = await (await fetch(`${web}${path}?page=2`)).text()
    assert.match(html, /<link rel="canonical" href="[^"]*\/paginacion-de-prueba\/\?page=2"/)
    assert.match(html, /rel="prev"/)
    assert.match(html, /aria-current="page"[^>]*>2</)
  } finally {
    for (const id of created) await call(`/api/pages/${id}?trash=true`, { token: admin.token, method: 'DELETE' })
    await call(`/api/categories/${category.json.doc.id}`, { token: admin.token, method: 'DELETE' })
  }
})

test('el enlace para crear la contraseña: página pública, y sin un permiso válido no cambia nada', async () => {
  const page = await fetch(`${cms}/admin/crear-contrasena`, { redirect: 'manual' })
  assert.equal(page.status, 200)
  const post = (path, body) => call(`/api/users/${path}`, { method: 'POST', body })
  for (const token of [undefined, '', 'inventado', { not_equals: '' }]) {
    assert.equal((await post('password/check', { token })).status, 410)
    assert.equal((await post('password/set', { token, password: 'clave-larga-de-prueba' })).status, 410)
  }
  assert.equal((await post(`${admin.user.id}/invite`, {})).status, 401)
})
