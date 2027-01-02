// Medición y resultados: qué puede leer la API, qué llega a la web y el informe de Screaming Frog.
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { test } from 'node:test'
import { crawlHost, csvRows, isCrawlIssues, maxUrls, readCrawl } from '../src/admin/seo/crawl.ts'
import { recordMissing, worthNoting } from '../src/collections/missing-paths/record.ts'
import { site as projectSite } from '../src/public/site.ts'
import { askSiteOnLogin } from '../src/shared/activeSite.ts'
import { platformEndpoints } from '../src/shared/platform.ts'
import { measurementShapes, seoGrant } from '../src/shared/seo.ts'

const market = {
  id: 2,
  siteId: 'acme-es',
  locale: 'es',
  name: 'Acme',
  url: 'https://es.acme.test',
  measurement: {
    searchConsole: 'sc-domain:acme.test',
    analyticsProperty: '123456',
    address: 'https://acme.test/es/',
    tagManager: 'GTM-ABC1234',
    analyticsTag: null,
    clarity: '',
  },
}

test('la web recibe solo lo que carga y la API solo de dónde leer', () => {
  const { measurement } = projectSite(market)
  assert.deepEqual(JSON.parse(JSON.stringify(measurement)), { tagManager: 'GTM-ABC1234' })
  assert.equal(projectSite({ ...market, measurement: { searchConsole: 'sc-domain:acme.test' } }).measurement, undefined)
  assert.deepEqual(seoGrant(market), {
    siteId: 'acme-es',
    url: 'https://es.acme.test',
    measured: 'https://acme.test/es/',
    searchConsole: 'sc-domain:acme.test',
    analytics: '123456',
  })
  assert.deepEqual(seoGrant({ siteId: 'a', url: 'https://a.test' }), { siteId: 'a', url: 'https://a.test' })
})

test('los identificadores mal copiados no pasan', () => {
  const good = {
    tagManager: 'GTM-ABC1234',
    analyticsTag: 'G-ABC1234567',
    clarity: 'abcd1234ef',
    searchConsole: 'https://acme.test/',
    analyticsProperty: '318053556',
    address: 'https://acme.test/es/',
  }
  const bad = {
    tagManager: 'G-ABC1234567',
    analyticsTag: 'UA-1234-1',
    clarity: '"><script>',
    searchConsole: 'acme.test',
    analyticsProperty: 'G-ABC',
    address: 'javascript:alert(1)',
  }
  for (const [name, shape] of Object.entries(measurementShapes)) {
    assert.match(good[name], shape)
    assert.doesNotMatch(bad[name], shape)
  }
})

test('el administrador elige sitio cada vez que entra; los demás conservan el suyo', () => {
  const login = (role, context = {}) => {
    const req = { context }
    askSiteOnLogin({ req, user: { role } })
    return req.responseHeaders?.get('Set-Cookie') ?? null
  }
  assert.match(login('admin'), /^cms-site=; Path=\/; Max-Age=0/)
  assert.equal(login('editor'), null)
  assert.equal(login('admin', { passwordCheck: true }), null, 'comprobar la contraseña no es entrar')
})

test('el permiso de resultados es del sitio activo y solo si la cuenta lo ve', async () => {
  process.env.PLATFORM_TOKEN_SECRET = 't'.repeat(40)
  const ask = async (cookie, found) => {
    const asked = []
    const response = await platformEndpoints[0].handler({
      user: { id: 1, role: 'admin' },
      searchParams: new URLSearchParams('scope=seo'),
      headers: new Headers({ cookie }),
      payload: {
        findByID: async options => {
          asked.push(options)
          return found
        },
      },
    })
    return { asked, status: response.status, body: await response.json() }
  }
  assert.equal((await ask('', market)).status, 401, 'sin sitio elegido')
  assert.equal((await ask('cms-site=9', null)).status, 401, 'un sitio que no puede ver')
  const { asked, body } = await ask('cms-site=2', market)
  assert.equal(asked[0].id, 2)
  assert.equal(asked[0].overrideAccess, false)
  assert.equal(JSON.parse(Buffer.from(body.token.split('.')[1], 'base64url')).seo.siteId, 'acme-es')
})

const header =
  '"Address","Content Type","Status Code","Status","Indexability","Indexability Status","Title 1","Meta Description 1","H1-1","Size (bytes)","Word Count","Crawl Depth"'
const row = (path, over = {}) => {
  const cells = {
    type: 'text/html; charset=UTF-8',
    status: 200,
    text: 'OK',
    index: 'Indexable',
    why: '',
    title: path,
    description: `d ${path}`,
    h1: 'H',
    size: 1000,
    words: 900,
    depth: 1,
    ...over,
  }
  return [`https://www.acme.test${path}`, ...Object.values(cells)]
    .map(cell => `"${String(cell).replaceAll('"', '""')}"`)
    .join(',')
}

test('Screaming Frog: resume la exportación por avisos', () => {
  const csv = [
    header,
    row('/'),
    row('/a', { title: 'Un "título", con\nsalto' }),
    row('/b', { title: 'Un "título", con\nsalto', depth: 6 }),
    row('/c', { title: '', h1: '', description: '', words: 20 }),
    row('/d', { index: 'Non-Indexable', why: 'noindex', title: '' }),
    row('/e', { index: 'Non-Indexable', why: 'Canonicalised', title: '' }),
    row('/old', { status: 301 }),
    row('/gone', { status: 404 }),
    row('/down', { status: 503 }),
    row('/robots', { status: 0, text: 'Blocked by robots.txt' }),
    row('/foto.jpg', { type: 'image/jpeg', size: 900_000 }),
  ].join('\r\n')
  const { pages, issues } = readCrawl(`\uFEFF${csv}`)
  assert.equal(pages, 6)
  const counts = Object.fromEntries(Object.entries(issues).map(([check, { count }]) => [check, count]))
  assert.deepEqual(counts, {
    broken: 1,
    failed: 1,
    noindex: 1,
    noTitle: 1,
    sameTitle: 2,
    noHeading: 1,
    noDescription: 1,
    redirected: 1,
    thin: 1,
    deep: 1,
    heavyImage: 1,
  })
  assert.ok(isCrawlIssues(issues))
  assert.equal(crawlHost(csv), 'acme.test')
  assert.equal(readCrawl('a,b\n1,2'), null)
  assert.deepEqual(csvRows('a,"b ""c"""\n1,2'), [
    ['a', 'b "c"'],
    ['1', '2'],
  ])
})

test('Screaming Frog: solo se guarda lo que tiene la forma esperada', () => {
  const url = 'https://acme.test/'
  assert.ok(isCrawlIssues({}))
  for (const wrong of [
    null,
    [],
    { otro: { count: 1, urls: [url] } },
    { broken: { count: 0, urls: [] } },
    { broken: { count: 1, urls: ['javascript:alert(1)'] } },
    { broken: { count: 60, urls: Array(maxUrls + 1).fill(url) } },
  ])
    assert.equal(isCrawlIssues(wrong), false)
})

test('404: se anota lo que pediría una persona, sin que un fallo llegue a la web', async () => {
  for (const path of ['/tours/camino-inca/', '/folleto.pdf/', '/oferta.html', '/administracion/'])
    assert.ok(worthNoting(path), path)
  for (const path of [
    null,
    '/wp-login.php/',
    '/.env/',
    '/es/wp-content/x/',
    '/foto.jpg/',
    '/admin/',
    `/${'a'.repeat(300)}/`,
  ])
    assert.ok(!worthNoting(path), String(path))

  const queries = []
  const warned = []
  const payload = {
    logger: { warn: message => warned.push(message) },
    db: { pool: { query: async (text, values) => queries.push([text.trim().split(' ')[0], values]) } },
  }
  const now = Date.now() + 1e9
  await recordMissing(payload, 2, '/vieja/', now)
  await recordMissing(payload, 2, '/vieja/', now + 1000)
  await recordMissing(payload, 2, '/.env/', now)
  assert.deepEqual(
    queries.map(([verb]) => verb),
    ['INSERT', 'DELETE', 'INSERT'],
    'la limpieza, una vez por hora',
  )
  assert.deepEqual(queries[0][1], [2, '/vieja/'])
  payload.db.pool.query = async () => {
    throw new Error('sin base')
  }
  await recordMissing(payload, 2, '/vieja/', now)
  assert.match(warned[0], /sin base/)
})
