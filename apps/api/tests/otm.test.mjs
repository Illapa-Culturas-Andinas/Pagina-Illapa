import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import { apiAudience, signToken } from '@platform/kernel/token'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'
import { UpstreamError } from '../dist/core/upstream.js'
import { OtmClient, OtmDenied, OtmUnexpected } from '../dist/modules/otm/otm.client.js'
import { openapi } from '../dist/modules/otm/otm.contract.js'
import { linesOf, splitDescription } from '../dist/modules/otm/otm.text.js'

const secret = 's'.repeat(40)
const panel = role => `Bearer ${signToken({ aud: apiAudience, sub: '7', role }, secret, 300)}`
const node = {
  id: 'SXRpbmVyYXJ5OjE=',
  name: 'Cusco &amp; Valle Sagrado',
  description:
    '<p>Visitar&aacute; Pisac.</p><p>Incluye una visita al mercado.</p><p><b>Incluye:</b></p><ul><li>- Gu&iacute;a</li><li>Entradas</li></ul><p>No incluye: Propinas</p>',
  descriptionShort: '<p>Un día en el valle</p>',
  updatedAt: '2026-12-01T00:00:00+00:00',
  booking: { id: 'secreto' },
}
const connection = {
  totalCount: 3,
  pageInfo: { hasNextPage: true, endCursor: 'abc' },
  edges: [{ node }, { node: { id: '2', name: 'CUSCO', description: '<p>.</p>' } }],
}

/** OTM simulado: sesiones con cuenta y una lista, con las respuestas que el caso necesite. */
async function fakeOtm(options = {}) {
  const seen = []
  let sessions = 0
  const server = createServer(async (request, response) => {
    let raw = ''
    for await (const chunk of request) raw += chunk
    const { query, variables } = JSON.parse(raw)
    seen.push({ method: request.method, query, variables, authorization: request.headers.authorization })
    const reply = body => response.setHeader('Content-Type', 'application/json').end(JSON.stringify(body))
    if (query.startsWith('mutation')) {
      if (variables.password !== 'buena') return reply({ data: { tokenAuth: { success: false, token: null } } })
      const token = { token: `sesion-${++sessions}`, payload: { exp: Math.floor(Date.now() / 1000) + 600 } }
      return reply({ data: { tokenAuth: { success: true, token } } })
    }
    if (request.headers.authorization !== `JWT ${options.valid?.() ?? `sesion-${sessions}`}`)
      return reply({ data: null, errors: [{ message: 'no autorizado' }] })
    reply({ data: { itineraryRelayAll: connection } })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return { seen, url: `http://127.0.0.1:${port}/api/graphql`, close: () => new Promise(done => server.close(done)) }
}

test('el acceso al OTM necesita dirección y credencial, y no viaja sin cifrar', () => {
  assert.equal(readConfig({ OTM_URL: 'https://otm.test/api/graphql' }).otm, undefined)
  assert.equal(readConfig({ OTM_TOKEN: 'abc' }).otm, undefined)
  assert.equal(readConfig({ OTM_URL: 'https://otm.test', OTM_USERNAME: 'web', OTM_PASSWORD: '' }).otm, undefined)
  assert.deepEqual(readConfig({ OTM_URL: 'https://otm.test/', OTM_TOKEN: 'abc', OTM_AUTH_SCHEME: 'Bearer' }).otm, {
    url: 'https://otm.test',
    access: { token: 'abc' },
    scheme: 'Bearer',
  })
  assert.throws(() => readConfig({ OTM_URL: 'http://otm.test', OTM_TOKEN: 'abc' }))
})

test('cualquier cuenta del panel busca itinerarios; nadie más', async () => {
  const otm = await fakeOtm()
  const env = { PLATFORM_TOKEN_SECRET: secret, OTM_URL: otm.url, OTM_USERNAME: 'web', OTM_PASSWORD: 'buena' }
  const on = await createApp(readConfig(env))
  const off = await createApp(readConfig({ PLATFORM_TOKEN_SECRET: secret }))
  const get = (app, query, authorization = panel('editor')) =>
    app.inject({ url: `/v1/otm/itineraries${query}`, headers: { authorization } })
  try {
    assert.equal((await get(on, '?language=es', 'Bearer otro')).statusCode, 403)
    assert.deepEqual((await get(off, '?language=es')).json(), { code: 'otm_off' })
    for (const bad of ['', '?language=fr', '?language=es&limit=51', '?language=es&search=', '?language=es&x=1'])
      assert.equal((await get(on, bad)).statusCode, 400, bad)
    assert.equal(otm.seen.length, 0, 'nada de eso llega al OTM')

    const response = await get(on, '?language=es&search=cusco&after=xyz&limit=2')
    assert.equal(response.statusCode, 200)
    const page = response.json()
    assert.deepEqual(page.items, [
      {
        id: node.id,
        title: 'Cusco & Valle Sagrado',
        summary: 'Un día en el valle',
        description: 'Visitará Pisac.\nIncluye una visita al mercado.',
        included: ['Guía', 'Entradas'],
        excluded: ['Propinas'],
        updatedAt: node.updatedAt,
      },
      { id: '2', title: 'CUSCO', summary: '', description: '', included: [], excluded: [], updatedAt: null },
    ])
    assert.deepEqual([page.total, page.next], [3, 'abc'])
    const ajv = new Ajv2020({ strict: false }).addSchema({ $id: 'otm', components: openapi.components })
    assert.ok(ajv.validate({ $ref: 'otm#/components/schemas/ItinerariesPage' }, page), ajv.errorsText())

    await get(on, '?language=pt')
    const [login, first, second] = otm.seen
    assert.equal(otm.seen.length, 3, 'la sesión se reutiliza')
    assert.equal(login.authorization, undefined)
    assert.deepEqual(first.variables, { first: 2, after: 'xyz', name: 'cusco', language: 'ES' })
    assert.deepEqual(second.variables, { first: 20, language: 'PT' })
    assert.ok(first.query.startsWith('query'))
    for (const own of ['booking', 'user', 'itinerary'])
      assert.ok(first.query.includes(`${own}: { id: { isNull: true } }`), own)
    assert.equal(first.authorization, 'JWT sesion-1')
  } finally {
    await on.close()
    await off.close()
    await otm.close()
  }
})

test('una sesión caducada se renueva una vez; una contraseña rechazada no se repite', async () => {
  const query = { language: 'es', limit: 1 }
  const access = { username: 'web', password: 'buena' }
  const list = { data: { itineraryRelayAll: connection } }
  const login = { data: { tokenAuth: { success: true, token: { token: 't' } } } }
  /** Cliente con respuestas en orden y reloj propio. */
  const client = (replies, config = {}) => {
    const calls = []
    const clock = { now: 1_800_000_000_000 }
    const upstream = {
      async json(_url, headers, body) {
        calls.push([body.query.startsWith('mutation') ? 'login' : 'list', headers.Authorization])
        const reply = replies.shift()
        if (reply instanceof Error) throw reply
        return reply
      },
    }
    return {
      calls,
      clock,
      otm: new OtmClient({ url: 'u', scheme: 'JWT', access, ...config }, upstream, () => clock.now),
    }
  }

  const stale = client([login, list, { errors: [{}] }, login, list])
  await stale.otm.itineraries(query)
  await stale.otm.itineraries(query)
  assert.deepEqual(
    stale.calls.map(([kind]) => kind),
    ['login', 'list', 'list', 'login', 'list'],
  )

  const refused = client([{ data: { tokenAuth: { success: false } } }, login, list])
  await assert.rejects(refused.otm.itineraries(query), OtmDenied)
  await assert.rejects(refused.otm.itineraries(query), OtmDenied)
  assert.equal(refused.calls.length, 1)
  refused.clock.now += 6 * 60_000
  await refused.otm.itineraries(query)

  const together = client([login, list, list])
  await Promise.all([together.otm.itineraries(query), together.otm.itineraries(query)])
  assert.equal(together.calls.filter(([kind]) => kind === 'login').length, 1)

  const denied = new UpstreamError('status', 401)
  const fixed = { access: { token: 'fijo' }, scheme: 'Bearer' }
  const token = client([denied, { errors: [{}] }, { data: {} }, list], fixed)
  await assert.rejects(token.otm.itineraries(query), OtmDenied)
  await assert.rejects(token.otm.itineraries(query), OtmUnexpected)
  await assert.rejects(token.otm.itineraries(query), OtmUnexpected)
  await token.otm.itineraries(query)
  assert.deepEqual(token.calls[0], ['list', 'Bearer fijo'])

  const still = client([login, list, denied, login, denied])
  await still.otm.itineraries(query)
  await assert.rejects(still.otm.itineraries(query), OtmDenied)
})

test('la descripción del OTM sale como texto, sin perder nada de lo escrito', () => {
  assert.deepEqual(
    linesOf('<style>p{}</style><!-- x --><p>&iquest;Qu&eacute;&nbsp; ver?<br>A&#241;o &#x32; &foo; 3 < 5</p>'),
    ['¿Qué ver?', 'Año 2 &foo; 3 < 5'],
  )
  assert.deepEqual(linesOf(null), [])
  assert.deepEqual(splitDescription('<p>Passeio.</p><p>INCLUI</p><p>• Guia</p><p>Não inclui:</p><p>Almoço</p>'), {
    description: 'Passeio.',
    included: ['Guia'],
    excluded: ['Almoço'],
  })
  assert.deepEqual(splitDescription('Tour.<br>Not included: tips<br>Included: guide'), {
    description: 'Tour.',
    included: ['guide'],
    excluded: ['tips'],
  })
})
