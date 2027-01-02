import assert from 'node:assert/strict'
import test from 'node:test'
import { apiAudience, signToken } from '@platform/kernel/token'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'
import { AssistantClient, AssistantTimeout } from '../dist/modules/assistant/assistant.client.js'
import { AssistantService } from '../dist/modules/assistant/assistant.service.js'

const secret = 's'.repeat(40)
const who = { userId: '7', role: 'editor', delegation: 'permiso-de-minutos' }
const thread = '11111111-2222-4333-8444-555555555555'

/** Constancia en memoria, con la misma forma que el repositorio. */
function memoryAudit() {
  const rows = []
  return {
    rows,
    async begin(caller, action, conversationId, pageId) {
      rows.push({ userId: caller.userId, role: caller.role, action, conversationId, pageId })
      return String(rows.length - 1)
    },
    async end(id, status, durationMs, saved) {
      Object.assign(rows[Number(id)], { status, saved, timed: durationMs >= 0 })
    },
  }
}
const fault = async (work, code, status) =>
  assert.rejects(work, error => {
    assert.deepEqual([error.code, error.getStatus()], [code, status])
    return true
  })

test('el cliente del asistente presenta el permiso de quien llama y nunca otra credencial', async () => {
  const calls = []
  const client = new AssistantClient('http://agent:8000', async (url, init) => {
    calls.push({ url, ...init })
    return { status: 201, json: async () => ({ id: thread }) }
  })
  assert.deepEqual(
    await client.call('/v1/conversations', 'abc', { method: 'POST', body: { text: 'hola' }, timeoutMs: 50 }),
    {
      status: 201,
      body: { id: thread },
    },
  )
  assert.equal(calls[0].url, 'http://agent:8000/v1/conversations')
  assert.equal(calls[0].headers.Authorization, 'JWT abc')
  assert.equal(calls[0].body, '{"text":"hola"}')
  const slow = new AssistantClient(
    'http://agent:8000',
    (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))),
  )
  await assert.rejects(slow.call('/v1/conversations', 'abc', { timeoutMs: 20 }), AssistantTimeout)
  const html = new AssistantClient('http://agent:8000', async () => ({
    status: 502,
    json: async () => Promise.reject(new Error('no es JSON')),
  }))
  assert.deepEqual(await html.call('/v1/conversations', 'abc', { timeoutMs: 50 }), { status: 502, body: null })
})

test('cada uso del asistente queda anotado antes de salir y se cierra con su resultado', async () => {
  const audit = memoryAudit()
  const calls = []
  let reply = { status: 200, body: { conversations: [] } }
  const client = {
    async call(path, delegation, init) {
      calls.push({ path, delegation, ...init })
      if (reply instanceof Error) throw reply
      return reply
    },
  }
  const service = new AssistantService(client, audit)
  assert.equal(service.enabled, true)

  assert.deepEqual(await service.list(who), { conversations: [] })
  reply = { status: 201, body: { id: thread, createdAt: 'hoy' } }
  assert.equal((await service.create(who)).id, thread)
  reply = { status: 200, body: { id: thread, messages: [], saved: true } }
  await service.send(who, thread, { text: '  mejora el título  ', pageId: 12 })
  assert.deepEqual(calls.at(-1), {
    path: `/v1/conversations/${thread}/messages`,
    delegation: 'permiso-de-minutos',
    method: 'POST',
    body: { text: 'mejora el título', pageId: 12 },
    timeoutMs: 300_000,
  })
  assert.deepEqual(
    audit.rows.map(row => [row.action, row.status, row.saved]),
    [
      ['list', 200, undefined],
      ['create', 201, undefined],
      ['message', 200, true],
    ],
  )
  assert.deepEqual(audit.rows[2], {
    userId: '7',
    role: 'editor',
    action: 'message',
    conversationId: thread,
    pageId: 12,
    status: 200,
    saved: true,
    timed: true,
  })
  assert.ok(!JSON.stringify(audit.rows).includes('mejora'), 'el texto del mensaje no se guarda')

  // Lo que responde el asistente cuando no va bien, tal como lo ve el panel.
  for (const [status, code, seen] of [
    [401, 'forbidden', 403],
    [403, 'forbidden', 403],
    [404, 'not_found', 404],
    [409, 'busy', 409],
    [500, 'assistant_failed', 502],
    [422, 'assistant_failed', 502],
  ]) {
    reply = { status, body: { detail: 'x' } }
    await fault(service.read(who, thread), code, seen)
    assert.equal(audit.rows.at(-1).status, seen)
  }
  // Si falla el proveedor del modelo, el panel sabe por qué; un detalle desconocido no sale.
  for (const [detail, code] of [
    ['model_credit', 'assistant_credit'],
    ['model_key', 'assistant_key'],
    ['model_busy', 'assistant_overloaded'],
    ['agent_failed', 'assistant_failed'],
  ]) {
    reply = { status: 502, body: { detail } }
    await fault(service.read(who, thread), code, 502)
  }
  reply = { status: 200, body: { text: 'Trek Salkantay' } }
  const field = { mode: 'write', label: 'Título', language: 'es', context: [{ label: 'Resumen', text: 'x' }] }
  assert.deepEqual(await service.suggest(who, { ...field, pageId: 12 }), { text: 'Trek Salkantay' })
  assert.deepEqual([calls.at(-1).path, calls.at(-1).body], ['/v1/suggestions', field])
  assert.deepEqual([audit.rows.at(-1).action, audit.rows.at(-1).pageId], ['suggest', 12])
  assert.ok(!JSON.stringify(audit.rows).includes('Salkantay'), 'la sugerencia no se guarda')
  const seo = { language: 'pt', keyword: 'trilha salkantay', context: [{ label: 'Título', text: 'Salkantay' }] }
  reply = { status: 200, body: { title: 'Trilha Salkantay' } }
  assert.deepEqual(await service.seo(who, { ...seo, pageId: 12 }), { title: 'Trilha Salkantay' })
  assert.deepEqual([calls.at(-1).path, calls.at(-1).body], ['/v1/seo', seo])
  assert.deepEqual([audit.rows.at(-1).action, audit.rows.at(-1).pageId], ['suggest', 12])
  reply = { status: 200, body: null }
  await fault(service.read(who, thread), 'assistant_failed', 502)
  reply = new AssistantTimeout()
  await fault(service.read(who, thread), 'timeout', 504)
  assert.equal(audit.rows.at(-1).status, 504)
  reply = new Error('ECONNREFUSED 10.0.0.5')
  await fault(service.read(who, thread), 'assistant_failed', 502)

  // Sin constancia no hay llamada.
  const before = calls.length
  const silent = new AssistantService(client, {
    begin: async () => Promise.reject(new Error('sin base')),
    end: async () => {},
  })
  await fault(silent.list(who), 'temporarily_unavailable', 503)
  assert.equal(calls.length, before)
  // Si no se puede cerrar la anotación, la respuesta llega igual.
  reply = { status: 200, body: { conversations: [] } }
  const unclosed = new AssistantService(client, {
    begin: async () => '1',
    end: async () => Promise.reject(new Error('sin base')),
  })
  assert.deepEqual(await unclosed.list(who), { conversations: [] })

  for (const off of [new AssistantService(null, audit), new AssistantService(client, null)]) {
    assert.equal(off.enabled, false)
    await fault(off.list(who), 'assistant_off', 503)
  }
})

test('las rutas del asistente piden el token del panel con su permiso y validan lo que llega', async () => {
  const app = await createApp(
    readConfig({
      PLATFORM_TOKEN_SECRET: secret,
      PANEL_ORIGINS: 'http://localhost:3001',
      ASSISTANT_URL: 'http://agent:8000/',
    }),
  )
  const sign = (claims, key = secret) => signToken({ aud: apiAudience, sub: '7', role: 'editor', ...claims }, key, 300)
  const call = (method, url, token, payload) =>
    app.inject({
      method,
      url,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(payload === undefined ? {} : { payload }),
    })
  try {
    assert.equal(readConfig({ ASSISTANT_URL: 'http://agent:8000/' }).assistantUrl, 'http://agent:8000')
    assert.equal(readConfig({}).assistantUrl, undefined)
    assert.throws(() => readConfig({ ASSISTANT_URL: 'agent:8000' }))

    assert.equal((await call('GET', '/v1/assistant/status')).statusCode, 403)
    assert.equal((await call('GET', '/v1/assistant/status', sign({}, 'x'.repeat(40)))).statusCode, 403)
    // Sin base de datos donde dejar constancia, el asistente consta como no disponible.
    assert.deepEqual((await call('GET', '/v1/assistant/status', sign({}))).json(), { enabled: false })

    const messages = `/v1/assistant/conversations/${thread}/messages`
    for (const [method, url] of [
      ['GET', '/v1/assistant/conversations'],
      ['POST', '/v1/assistant/conversations'],
      ['GET', messages],
      ['POST', messages],
    ]) {
      assert.equal((await call(method, url)).statusCode, 403, `${method} ${url} sin token`)
      // Un token del panel sin el permiso del CMS (el de consultas y hojas) no sirve aquí.
      const plain = await call(method, url, sign({}), method === 'POST' ? { text: 'hola' } : undefined)
      assert.deepEqual([plain.statusCode, plain.json()], [403, { code: 'forbidden' }], `${method} ${url} sin permiso`)
    }
    const token = sign({ cms: 'permiso-de-minutos' })
    assert.deepEqual((await call('GET', '/v1/assistant/conversations', token)).json(), { code: 'assistant_off' })
    assert.equal((await call('GET', '/v1/assistant/conversations/no-es-un-id/messages', token)).statusCode, 400)
    for (const bad of [
      {},
      { text: '' },
      { text: '   ' },
      { text: 'x'.repeat(8001) },
      { text: 'hola', pageId: 0 },
      { text: 'hola', pageId: '3' },
      { text: 'hola', otro: 1 },
    ]) {
      const response = await call('POST', messages, token, bad)
      assert.deepEqual(
        [response.statusCode, response.json()],
        [400, { code: 'invalid_request' }],
        JSON.stringify(bad).slice(0, 40),
      )
    }
    assert.equal((await call('POST', messages, token, { text: 'hola', pageId: 3 })).statusCode, 503)

    const suggestions = '/v1/assistant/suggestions'
    const field = { mode: 'complete', label: 'Resumen', language: 'pt', text: 'Trilha', maxLength: 300 }
    assert.equal((await call('POST', suggestions, sign({}), field)).statusCode, 403)
    for (const bad of [{}, { ...field, language: 'fr' }, { ...field, mode: 'publish' }, { ...field, otro: 1 }])
      assert.equal((await call('POST', suggestions, token, bad)).statusCode, 400)
    assert.equal((await call('POST', suggestions, token, field)).statusCode, 503)

    const seo = { language: 'es', context: [{ label: 'Título', text: 'Puno' }] }
    assert.equal((await call('POST', '/v1/assistant/seo', sign({}), seo)).statusCode, 403)
    for (const bad of [{}, { ...seo, context: [] }, { ...seo, notes: 'x'.repeat(6001) }])
      assert.equal((await call('POST', '/v1/assistant/seo', token, bad)).statusCode, 400)
    const whole = { ...seo, context: Array.from({ length: 20 }, () => ({ label: 'Texto', text: 'ñ'.repeat(4000) })) }
    assert.equal((await call('POST', '/v1/assistant/seo', token, whole)).statusCode, 503, 'cabe una página larga')

    // El navegador del panel puede enviar mensajes (POST) desde el origen del CMS, y solo desde él.
    const preflight = origin =>
      app.inject({ method: 'OPTIONS', url: messages, headers: { origin, 'access-control-request-method': 'POST' } })
    const allowed = await preflight('http://localhost:3001')
    assert.equal(allowed.statusCode, 204)
    assert.match(allowed.headers['access-control-allow-methods'], /POST/)
    assert.equal((await preflight('https://otro.example')).headers['access-control-allow-origin'], undefined)
  } finally {
    await app.close()
  }
})

test('mensajes al asistente: un tope por persona; pasado, 429 sin llamar al asistente ni dejar constancia', async () => {
  const { Limits } = await import('../dist/core/limits.js')
  const calls = []
  const client = {
    call: async path => {
      calls.push(path)
      return { status: 200, body: { id: thread, messages: [] } }
    },
  }
  const audit = memoryAudit()
  const service = new AssistantService(client, audit, new Limits().limiter({ limit: 2, windowMs: 60_000 }))
  const message = { text: 'hola' }
  await service.send(who, thread, message)
  await service.send(who, thread, message)
  await fault(service.send(who, thread, message), 'rate_limited', 429)
  assert.equal(calls.length, 2)
  assert.equal(audit.rows.length, 2)
  await service.send({ ...who, userId: '8' }, thread, message)
  assert.equal(calls.length, 3, 'el tope es de cada persona')
  await service.read(who, thread)
  assert.equal(calls.length, 4, 'leer no cuenta')
  assert.equal(readConfig({}).assistantMessageLimit, 60)
  assert.equal(readConfig({ ASSISTANT_MESSAGE_LIMIT: '5' }).assistantMessageLimit, 5)
})
