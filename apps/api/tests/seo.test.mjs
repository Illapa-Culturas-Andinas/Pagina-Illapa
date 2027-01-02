import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createVerify, generateKeyPairSync } from 'node:crypto'
import test from 'node:test'
import { apiAudience, signToken } from '@platform/kernel/token'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'
import { UpstreamError } from '../dist/core/upstream.js'
import { Clarity } from '../dist/modules/seo/clarity.client.js'
import { Analytics, GoogleAccess, SearchConsole } from '../dist/modules/seo/google.client.js'
import { PageSpeed } from '../dist/modules/seo/pagespeed.client.js'
import { openapi } from '../dist/modules/seo/seo.contract.js'
import { belongs, grantOf, pagePattern, periodOf } from '../dist/modules/seo/seo.policy.js'
import { SeoService } from '../dist/modules/seo/seo.service.js'

const secret = 's'.repeat(40)
const pair = generateKeyPairSync('rsa', { modulusLength: 2048 })
const privateKey = pair.privateKey.export({ type: 'pkcs8', format: 'pem' })
const account = { client_email: 'web@acme.test', private_key: privateKey }
const grant = {
  siteId: 'acme-es',
  url: 'https://es.acme.test',
  measured: 'https://es.acme.test',
  searchConsole: 'sc-domain:acme.test',
  analytics: '318053556',
}
const now = Date.parse('2027-01-10T12:00:00Z')
const ajv = new Ajv2020({ strict: false }).addSchema({ $id: 'seo', components: openapi.components })
const fits = (name, value) =>
  assert.ok(ajv.validate({ $ref: `seo#/components/schemas/${name}` }, value), ajv.errorsText())
const access = { headers: async () => ({ Authorization: 'Bearer g' }) }
/** Servicio simulado que anota lo que se le pide. */
const upstream = reply => {
  const calls = []
  return { calls, json: async (url, headers, body) => (calls.push({ url, headers, body }), reply(url, body)) }
}

test('accesos: la cuenta de Google entra como JSON o en base64, y una a medias detiene el arranque', () => {
  const text = JSON.stringify(account)
  for (const value of [text, Buffer.from(text).toString('base64')])
    assert.equal(readConfig({ GOOGLE_SERVICE_ACCOUNT: value }).seo.google.email, 'web@acme.test')
  assert.deepEqual(readConfig({}).seo, { google: undefined, pageSpeedKey: undefined, clarity: new Map() })
  for (const bad of ['{}', 'nada', JSON.stringify({ ...account, private_key: 'x' })])
    assert.throws(() => readConfig({ GOOGLE_SERVICE_ACCOUNT: bad }), { message: 'Invalid GOOGLE_SERVICE_ACCOUNT' })
  assert.equal(readConfig({ CLARITY_API_TOKENS: 'acme-es:a.b:c, acme-en:d' }).seo.clarity.get('acme-es'), 'a.b:c')
  assert.throws(() => readConfig({ CLARITY_API_TOKENS: 'solo-un-token' }))
})

test('el sitio y sus propiedades salen del token: sin ellos, o de otro sitio, no se lee nada', async () => {
  const app = await createApp(readConfig({ PLATFORM_TOKEN_SECRET: secret }))
  const get = (path, seo) =>
    app.inject({
      url: `/v1/seo/${path}`,
      headers: {
        authorization: `Bearer ${signToken({ aud: apiAudience, sub: '7', role: 'editor', seo }, secret, 300)}`,
      },
    })
  try {
    assert.equal((await app.inject({ url: '/v1/seo/overview' })).statusCode, 403)
    assert.equal((await get('overview')).statusCode, 403)
    assert.equal((await get('overview?days=5', grant)).statusCode, 400)
    assert.equal((await get('overview?site=otro', grant)).statusCode, 400)
    const overview = (await get('overview', grant)).json()
    fits('SeoOverview', overview)
    assert.deepEqual([overview.days, overview.search, overview.speed], [28, { state: 'off' }, false])
    const speed = url => get(`speed?url=${encodeURIComponent(url)}`, grant)
    for (const foreign of ['https://otro.test/', 'http://es.acme.test/', 'https://es.acme.test@otro.test/', 'x'])
      assert.equal((await speed(foreign)).statusCode, 400, foreign)
    assert.deepEqual((await speed('https://es.acme.test/tours/')).json(), { code: 'speed_off' })
    const before = { ...grant, measured: 'https://acme.test/es/' }
    const old = await get(`speed?url=${encodeURIComponent('https://acme.test/es/tours/')}`, before)
    assert.deepEqual(old.json(), { code: 'speed_off' }, 'la web anterior también se puede medir')
  } finally {
    await app.close()
  }
})

test('periodos, páginas del sitio y lo que se acepta del token', () => {
  assert.deepEqual(periodOf(7, now), {
    current: { from: '2027-01-01', to: '2027-01-07' },
    previous: { from: '2026-12-25', to: '2026-12-31' },
  })
  const own = new RegExp(pagePattern('https://www.acme.test/es/'))
  for (const yes of ['https://acme.test/es', 'https://www.acme.test/es/tours/']) assert.ok(own.test(yes), yes)
  for (const no of ['https://acme.test/', 'https://acme.test/especial/', 'https://acmeXtest/es/'])
    assert.ok(!own.test(no), no)
  assert.ok(new RegExp(pagePattern('https://acme.test')).test('https://acme.test/a/'))
  assert.equal(belongs('https://acme.test/es/a', 'https://acme.test/es'), true)
  assert.equal(belongs('https://acme.test/especial', 'https://acme.test/es'), false)
  assert.deepEqual(grantOf({ seo: { ...grant, analytics: '1 OR 1', searchConsole: 'otra cosa' } }), {
    ...grant,
    analytics: undefined,
    searchConsole: undefined,
  })
  const plain = { ...grant, measured: undefined }
  assert.equal(grantOf({ seo: plain }).measured, grant.url, 'sin otra dirección, la del sitio')
  assert.equal(grantOf({ seo: { ...plain, measured: 'https://acme.test/en/' } }).measured, 'https://acme.test/en/')
  assert.throws(() => grantOf({ seo: { siteId: 'acme-es', url: 'ftp://x' } }))
})

test('el permiso de Google va firmado, es de solo lectura y se reutiliza', async () => {
  const clock = { now }
  const google = upstream(() => ({ access_token: `t${google.calls.length}`, expires_in: 3600 }))
  const permit = new GoogleAccess({ email: account.client_email, privateKey }, google, () => clock.now)
  const [first, second] = await Promise.all([permit.headers(), permit.headers()])
  assert.deepEqual([first, second], [{ Authorization: 'Bearer t1' }, { Authorization: 'Bearer t1' }])
  const [header, claims, signature] = google.calls[0].body.assertion.split('.')
  assert.ok(createVerify('RSA-SHA256').update(`${header}.${claims}`).verify(pair.publicKey, signature, 'base64url'))
  const { iss, scope } = JSON.parse(Buffer.from(claims, 'base64url'))
  assert.equal(iss, account.client_email)
  assert.ok(scope.split(' ').every(each => each.endsWith('.readonly')))
  clock.now += 3600_000
  assert.deepEqual(await permit.headers(), { Authorization: 'Bearer t2' })
  await assert.rejects(
    new GoogleAccess(
      { email: 'x', privateKey },
      upstream(() => ({})),
    ).headers(),
  )
})

test('Search Console: solo las páginas del sitio, con las búsquedas que están cerca de la primera página', async () => {
  const row = (key, impressions, position) => ({ keys: [key], clicks: 1, impressions, ctr: 0.1, position })
  const google = upstream((_url, { dimensions }) => {
    if (!dimensions) return { rows: [{ clicks: 10, impressions: 100, ctr: 0.1, position: 8 }] }
    if (dimensions[0] === 'query') return { rows: [row('primera', 900, 2), row('cerca', 50, 11), row('mejor', 80, 6)] }
    return dimensions[0] === 'date' ? { rows: [row('2027-01-01', 5, 3)] } : {}
  })
  const console = new SearchConsole(access, google)
  const search = await console.search(grant, periodOf(7, now))
  fits('SeoSearch', search)
  assert.deepEqual(
    search.nearly.map(({ key }) => key),
    ['mejor', 'cerca'],
  )
  assert.deepEqual(search.days, [{ date: '2027-01-01', clicks: 1, impressions: 5 }])
  assert.deepEqual(search.pages, [])
  for (const { url, headers, body } of google.calls) {
    assert.ok(url.includes('/sites/sc-domain%3Aacme.test/searchAnalytics/query'))
    assert.equal(headers.Authorization, 'Bearer g')
    assert.equal(body.dimensionFilterGroups[0].filters[0].expression, pagePattern(grant.measured))
  }

  google.calls.length = 0
  const ai = await console.ai(grant, periodOf(7, now))
  fits('SeoAi', ai)
  assert.ok(google.calls.every(({ body }) => body.scope === 'generativeAi'))
  assert.deepEqual(ai.totals, { clicks: 10, impressions: 100 })
})

test('Analytics: visitas del sitio, canales y asistentes de IA', async () => {
  const report = (...rows) => ({
    rows: rows.map(([name, ...values]) => ({
      ...(name && { dimensionValues: [{ value: name }] }),
      metricValues: values.map(value => ({ value })),
    })),
  })
  const google = upstream(() => ({
    reports: [
      report([null, '40', '30', '2']),
      {},
      report(['Organic Search', '25', '1']),
      report(['chatgpt.com', '3', '1']),
    ],
  }))
  const visits = await new Analytics(access, google).visits(
    { ...grant, measured: 'https://acme.test/es' },
    periodOf(7, now),
  )
  fits('SeoAnalytics', visits)
  assert.deepEqual(visits.totals, { sessions: 40, users: 30, keyEvents: 2 })
  assert.deepEqual(visits.previous, { sessions: 0, users: 0, keyEvents: 0 })
  assert.deepEqual(visits.assistants, [{ name: 'chatgpt.com', sessions: 3, keyEvents: 1 }])
  const { requests } = google.calls[0].body
  const [hosts, folder] = requests[0].dimensionFilter.andGroup.expressions
  assert.deepEqual(hosts.filter.inListFilter.values, ['acme.test', 'www.acme.test'])
  assert.equal(folder.filter.stringFilter.value, '/es')
  const sources = new RegExp(requests[3].dimensionFilter.andGroup.expressions[2].filter.stringFilter.value)
  for (const yes of ['chatgpt.com', 'www.perplexity.ai', 'claude.ai', 'copilot.microsoft.com'])
    assert.ok(sources.test(yes))
  for (const no of ['google', 'notclaude.ai', 'facebook.com']) assert.ok(!sources.test(no), no)
  await assert.rejects(
    new Analytics(
      access,
      upstream(() => ({})),
    ).visits(grant, periodOf(7, now)),
  )
})

test('Clarity: entiende sus nombres, con o sin espacios, y no inventa lo que falta', async () => {
  const clarity = upstream(() => [
    { metricName: 'Traffic', information: [{ totalSessionCount: '120' }] },
    { metricName: 'Dead Click Count', information: [{ sessionsWithMetricPercentage: 4.5 }] },
    { metricName: 'RageClickCount', information: [{ sessionsWithMetricPercentage: '0' }] },
    { metricName: 'ScrollDepth', information: [{ averageScrollDepth: 61.2 }] },
  ])
  const behavior = await new Clarity('t', clarity).behavior()
  fits('SeoBehavior', behavior)
  assert.deepEqual(
    [behavior.sessions, behavior.deadClicks, behavior.rageClicks, behavior.scrollDepth, behavior.quickBacks],
    [120, 4.5, 0, 61.2, null],
  )
  await assert.rejects(
    new Clarity(
      't',
      upstream(() => ({})),
    ).behavior(),
  )
})

test('PageSpeed: notas, datos reales y arreglos en orden', async () => {
  const audit = (title, score, savings) => ({ title, score, displayValue: 'x', metricSavings: savings })
  const refs = (...ids) => ids.map(id => (Array.isArray(id) ? { id: id[0], group: id[1] } : { id }))
  const speed = upstream(() => ({
    loadingExperience: {
      origin_fallback: true,
      metrics: {
        LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2600, category: 'AVERAGE' },
        CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 5, category: 'FAST' },
      },
    },
    lighthouseResult: {
      fetchTime: '2027-01-10T12:00:00Z',
      categories: {
        performance: {
          score: 0.515,
          auditRefs: refs(['largest-contentful-paint', 'metrics'], 'poco', 'mucho', 'bien'),
        },
        seo: { score: 0.9, auditRefs: refs('titulo') },
        accessibility: { score: null, auditRefs: refs('poco') },
      },
      audits: {
        'largest-contentful-paint': { ...audit('LCP', 0.2), numericValue: 4200 },
        poco: audit('Poco', 0.5, { LCP: 100 }),
        mucho: audit('Mucho', 0, { LCP: 900, FCP: 100 }),
        bien: audit('Bien', 1),
        titulo: audit('Título', 0),
      },
    },
  }))
  const query = { url: 'https://es.acme.test/', device: 'mobile', language: 'es' }
  const result = await new PageSpeed('clave', speed).check(query)
  fits('SeoSpeed', result)
  assert.deepEqual(result.scores, { performance: 52, accessibility: null, bestPractices: null, seo: 90 })
  assert.deepEqual(result.field.lcp, { value: 2600, rating: 'improve' })
  assert.deepEqual([result.field.source, result.field.cls.value, result.field.inp], ['origin', 0.05, null])
  assert.deepEqual(
    result.fixes.map(({ title }) => title),
    ['Título', 'Mucho', 'Poco'],
  )
  assert.ok(!speed.calls[0].url.includes('clave'), 'la clave no va en la dirección')
  await assert.rejects(
    new PageSpeed(
      'k',
      upstream(() => ({ lighthouseResult: { runtimeError: {} } })),
    ).check(query),
  )
})

test('una fuente que falla no tapa a las demás, y lo leído se recuerda', async () => {
  const clock = { now }
  const asked = []
  const answer = (name, result) => async () => {
    asked.push(name)
    if (result instanceof Error) throw result
    return result
  }
  const seo = new SeoService(
    {
      search: { search: answer('search', { state: 'ok' }), ai: answer('ai', new UpstreamError('status', 403)) },
      analytics: { visits: answer('visits', new UpstreamError('timeout')) },
      clarity: new Map([['otro', {}]]),
      speed: { check: answer('speed', new Error()) },
    },
    () => clock.now,
  )
  const states = async (days = 28, seen = grant) => {
    const { search, ai, analytics, behavior } = await seo.overview(seen, days)
    return [search, ai, analytics, behavior].map(({ state }) => state)
  }
  assert.deepEqual(await states(), ['ok', 'denied', 'failed', 'off'])
  await states()
  assert.equal(asked.length, 3, 'la segunda vez sale de la memoria, también los fallos')
  clock.now += 6 * 60_000
  await states()
  assert.deepEqual(asked.slice(3), ['ai', 'visits'], 'solo se insiste en lo que falló')
  await states(7)
  assert.equal(asked.length, 8)
  assert.deepEqual(await states(28, { siteId: 'otro', measured: 'https://otro.test' }), [
    'unset',
    'unset',
    'unset',
    'failed',
  ])
  await assert.rejects(seo.speed({ url: 'u' }), { code: 'speed_failed' })
  await assert.rejects(seo.speed({ url: 'u' }), { code: 'speed_failed' })
  assert.equal(asked.filter(name => name === 'speed').length, 2, 'una medición fallida se puede repetir')
})
