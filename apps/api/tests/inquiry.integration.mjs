import assert from 'node:assert/strict'
import process from 'node:process'
import test from 'node:test'
import pg from 'pg'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'
import { openapi } from '../dist/modules/inquiry/inquiry.contract.js'
import { InquiryRepository } from '../dist/modules/inquiry/inquiry.repository.js'
import { Hasher } from '../dist/core/hasher.js'
import { OutboxWorker } from '../dist/modules/inquiry/inquiry.outbox.js'
import { ClaimRepository } from '../dist/modules/claim/claim.repository.js'
import { openapi as claimApi } from '../dist/modules/claim/claim.contract.js'
import { apiAudience, signToken } from '@platform/kernel/token'
import { migrate } from '../scripts/migrate.mjs'

// La batería reinicia el servidor en un puerto fijo: no se reutilizan conexiones de uno ya cerrado.
const fetch = (url, init = {}) => globalThis.fetch(url, { ...init, headers: { ...init.headers, connection: 'close' } })

test('HTTP y PostgreSQL reales: peticiones inválidas, captura duradera, carreras, cola de salida y vuelta atrás en una base desechable', async () => {
  assert.equal(process.env.INQUIRY_DISPOSABLE_DATABASE, 'api_ter32_test', 'Explicit disposable attestation required')
  assert.ok(process.env.INQUIRY_DATABASE_URL)
  const pool = new pg.Pool({ connectionString: process.env.INQUIRY_DATABASE_URL })
  let app
  try {
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name, 'api_ter32_test')
    await pool.query("COMMENT ON DATABASE api_ter32_test IS 'api:ter32:disposable'")
    await migrate(pool)
    await assert.rejects(migrate(pool, 'down', 'wrong'))
    await pool.query('COMMENT ON DATABASE api_ter32_test IS NULL')
    await assert.rejects(migrate(pool, 'down', process.env.INQUIRY_DISPOSABLE_DATABASE))
    await pool.query("COMMENT ON DATABASE api_ter32_test IS 'api:ter32:disposable'")
    await pool.query('TRUNCATE inquiry.requests CASCADE')
    // Una base dañada o ajena nunca da por buena una actualización.
    await pool.query('ALTER TABLE inquiry.events RENAME TO events_damaged')
    await assert.rejects(migrate(pool), /Inconsistent schema/)
    await pool.query('ALTER TABLE inquiry.events_damaged RENAME TO events')
    await pool.query('CREATE TABLE public.payload_migrations (id integer)')
    try {
      await assert.rejects(migrate(pool), /must not be the CMS database/)
      await assert.rejects(
        migrate(pool, 'down', process.env.INQUIRY_DISPOSABLE_DATABASE),
        /must not be the CMS database/,
      )
    } finally {
      await pool.query('DROP TABLE public.payload_migrations')
    }
    await migrate(pool)
    await pool.query('CREATE TABLE public.payload_preferences (id integer)')
    try {
      await assert.rejects(migrate(pool), /must not be the CMS database/)
    } finally {
      await pool.query('DROP TABLE public.payload_preferences')
    }
    const config = readConfig({
      INQUIRY_CAPTURE_ENABLED: 'true',
      INQUIRY_DATABASE_URL: process.env.INQUIRY_DATABASE_URL,
      INQUIRY_HASH_SECRET: 'synthetic-test-only-secret-with-32-characters',
      INQUIRY_SITE_IDS: 'fixture,other',
      INQUIRY_ORIGINS: 'http://127.0.0.1:3200',
      INQUIRY_RATE_LIMIT: '1000',
      PLATFORM_TOKEN_SECRET: 'synthetic-test-only-secret-with-32-characters',
      PANEL_ORIGINS: 'https://cms.example.test',
    })
    app = await createApp(config)
    await app.listen(3202, '127.0.0.1')
    const url = 'http://127.0.0.1:3202/v1/inquiries'
    const body = {
      siteId: 'fixture',
      name: 'Synthetic',
      email: 'test@example.invalid',
      message: "O'Brien; DROP TABLE requests;",
      website: '',
    }
    const send = (payload = body, key = randomUUID(), overrides = {}) =>
      fetch(url, {
        method: 'POST',
        headers: {
          origin: config.origins[0],
          'content-type': 'application/json',
          'idempotency-key': key,
          ...overrides,
        },
        body: JSON.stringify(payload),
      })
    assert.equal((await send(body, randomUUID(), { origin: 'https://denied.invalid' })).status, 403)
    assert.equal((await fetch(url, { method: 'POST' })).status, 403)
    assert.equal((await send({ ...body, siteId: 'denied' })).status, 403)
    for (const payload of [
      { ...body, website: 'bot' },
      { ...body, extra: 'no' },
      { ...body, email: 'bad' },
      { ...body, message: 'a'.repeat(4001) },
    ])
      assert.equal((await send(payload)).status, 400)
    assert.equal((await send(body, 'short')).status, 400)
    assert.equal((await send({ ...body, message: 'x'.repeat(17000) })).status, 413)
    assert.equal(
      (
        await fetch(url, {
          method: 'POST',
          headers: { origin: config.origins[0], 'content-type': 'application/json' },
          body: '{broken',
        })
      ).status,
      400,
    )
    assert.equal((await send(body, randomUUID(), { 'content-type': 'text/xml' })).status, 415)
    const preflight = await fetch(url, {
      method: 'OPTIONS',
      headers: {
        origin: config.origins[0],
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,idempotency-key',
      },
    })
    assert.equal(preflight.status, 204)
    assert.equal(preflight.headers.get('access-control-allow-origin'), config.origins[0])
    const key = randomUUID()
    const responses = await Promise.all(Array.from({ length: 12 }, () => send(body, key)))
    for (const response of responses) assert.equal(response.status, 202)
    const results = await Promise.all(responses.map(r => r.json()))
    assert.equal(new Set(results.map(r => r.id)).size, 1)
    assert.equal(new Ajv2020().compile(openapi.components.schemas.Accepted)(results[0]), true)
    assert.equal((await pool.query('SELECT count(*) FROM inquiry.requests')).rows[0].count, '1')
    assert.equal((await send({ ...body, message: 'changed' }, key)).status, 409)
    assert.equal((await send({ ...body, siteId: 'other' }, key)).status, 202)
    assert.equal(await new OutboxWorker(pool).runOne(), false)
    assert.equal(
      (await pool.query("SELECT count(*) FROM inquiry.outbox WHERE state='pending' AND attempts=0")).rows[0].count,
      '2',
    )
    const store = new InquiryRepository(pool, new Hasher(config.hashSecret))
    const delivered = new Set()
    // Test-only adapter: no production network transport exists.
    const adapter = {
      async deliver(id) {
        assert.equal(delivered.has(id), false)
        delivered.add(id)
      },
    }
    const workers = [new OutboxWorker(pool, adapter), new OutboxWorker(pool, adapter)]
    await Promise.all(workers.map(w => w.runOne()))
    assert.equal(delivered.size, 2)
    assert.equal(await workers[0].runOne(), false)
    await send(body)
    const failing = new OutboxWorker(pool, {
      async deliver() {
        throw new Error('sensitive provider error must never persist')
      },
    })
    for (let attempt = 1; attempt <= 5; attempt++) {
      await pool.query("UPDATE inquiry.outbox SET next_attempt_at=now() WHERE state IN ('pending','retry')")
      assert.equal(await failing.runOne(), true)
      const row = (await pool.query("SELECT * FROM inquiry.outbox WHERE state IN ('retry','failed')")).rows[0]
      assert.equal(row.attempts, attempt)
      assert.equal(row.state, attempt === 5 ? 'failed' : 'retry')
      if (attempt < 5) assert.equal(await failing.runOne(), false)
    }
    assert.equal(await failing.runOne(), false)
    assert.equal((await pool.query("SELECT count(*) FROM inquiry.events WHERE state='failed'")).rows[0].count, '1')
    assert.equal(await store.purge(), 0)
    await pool.query("UPDATE inquiry.outbox SET updated_at=now()-interval '3 days'")
    assert.equal(await store.purge(1), 2)
    assert.equal(
      (await pool.query('SELECT count(*) FROM inquiry.requests')).rows[0].count,
      '1',
      'failed work preserved',
    )
    await app.close()
    app = undefined
    // Reinicio con un límite estricto: un X-Forwarded-For falsificado no esquiva el cupo de la IP de la conexión.
    // La cuenta del visitante vive en la base y sobrevive al reinicio: se parte de cero.
    await pool.query('TRUNCATE limits.windows')
    app = await createApp({ ...config, rateLimit: 1 })
    await app.listen(3202, '127.0.0.1')
    assert.equal((await send(body, randomUUID(), { 'x-forwarded-for': '192.0.2.1' })).status, 202)
    const limited = await send(body, randomUUID(), { 'x-forwarded-for': '192.0.2.2' })
    assert.equal(limited.status, 429)
    assert.equal(limited.headers.get('retry-after'), '60')
    await app.close()
    app = undefined
    app = await createApp({ ...config, origins: [] })
    await app.listen(3202, '127.0.0.1')
    assert.equal((await send()).status, 503)
    await app.close()
    app = undefined
    await migrate(pool, 'down', process.env.INQUIRY_DISPOSABLE_DATABASE)
    assert.equal((await pool.query("SELECT to_regnamespace('inquiry') AS schema")).rows[0].schema, null)
    await migrate(pool)
    await migrate(pool)
    app = await createApp(config)
    await app.listen(3202, '127.0.0.1')
    // Un fallo de la base nunca da la consulta por recibida ni enseña SQL, el cuerpo o la configuración.
    await pool.query('ALTER TABLE inquiry.requests RENAME TO unavailable_requests')
    const unavailable = await send()
    assert.equal(unavailable.status, 503)
    assert.deepEqual(await unavailable.json(), { code: 'temporarily_unavailable' })
    await pool.query('ALTER TABLE inquiry.unavailable_requests RENAME TO requests')
    const before = (await pool.query('SELECT count(*) FROM inquiry.requests')).rows[0].count
    await pool.query('ALTER TABLE inquiry.outbox RENAME TO unavailable_outbox')
    assert.equal((await send()).status, 503)
    assert.equal(
      (await pool.query('SELECT count(*) FROM inquiry.requests')).rows[0].count,
      before,
      'outbox failure rolls back capture',
    )
    await pool.query('ALTER TABLE inquiry.unavailable_outbox RENAME TO outbox')
    const raceKey = randomUUID()
    const race = await Promise.all([send(body, raceKey), send({ ...body, message: 'different' }, raceKey)])
    assert.deepEqual(race.map(r => r.status).sort(), [202, 409])
    // Un adaptador futuro tiene que abortar: un tiempo agotado deja un reintento guardado, nunca una entrega falsa.
    const timeoutWorker = new OutboxWorker(pool, {
      deliver(_id, _body, signal) {
        return new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(new Error('test timeout')), { once: true }),
        )
      },
    })
    assert.equal(await timeoutWorker.runOne(), true)
    assert.equal((await pool.query("SELECT attempts FROM inquiry.outbox WHERE state='retry'")).rows[0].attempts, 1)
    // La recuperación tras un intento fallido queda registrada.
    await pool.query("UPDATE inquiry.outbox SET next_attempt_at=now() WHERE state='retry'")
    assert.equal(await new OutboxWorker(pool, adapter).runOne(), true)
    assert.equal((await pool.query("SELECT attempts FROM inquiry.outbox WHERE state='delivered'")).rows[0].attempts, 2)
    // ---- Libro de reclamaciones: mismos controles, numeración correlativa y una sola respuesta ----
    const claimsUrl = 'http://127.0.0.1:3202/v1/claims'
    const claim = {
      siteId: 'fixture',
      language: 'es',
      firstName: 'Synthetic',
      lastName: "O'Brien",
      documentType: 'passport',
      documentNumber: 'X1234567',
      email: 'test@example.invalid',
      phone: '+51 900 000 000',
      address: 'Calle Falsa 123',
      kind: 'claim',
      goodType: 'service',
      service: 'Tour; DROP TABLE records;',
      detail: 'Detalle',
      request: 'Pedido',
      accepted: true,
      website: '',
    }
    const file = (payload = claim, key = randomUUID(), overrides = {}) =>
      fetch(claimsUrl, {
        method: 'POST',
        headers: {
          origin: config.origins[0],
          'content-type': 'application/json',
          'idempotency-key': key,
          ...overrides,
        },
        body: JSON.stringify(payload),
      })
    assert.equal((await file(claim, randomUUID(), { origin: 'https://denied.invalid' })).status, 403)
    assert.equal((await file({ ...claim, siteId: 'denied' })).status, 403)
    for (const payload of [
      { ...claim, website: 'bot' },
      { ...claim, accepted: false },
      { ...claim, kind: 'other' },
      { ...claim, extra: 1 },
    ])
      assert.equal((await file(payload)).status, 400)
    assert.equal((await pool.query('SELECT count(*) FROM claim.records')).rows[0].count, '0')
    // Doce envíos de la misma hoja a la vez: una sola hoja y un solo número.
    const claimKey = randomUUID()
    const filed = await Promise.all(Array.from({ length: 12 }, () => file(claim, claimKey)))
    for (const response of filed) assert.equal(response.status, 201)
    const sheets = await Promise.all(filed.map(r => r.json()))
    assert.equal(new Set(sheets.map(s => s.number)).size, 1)
    assert.match(sheets[0].number, /^\d{4}-000001$/)
    assert.equal(
      new Ajv2020({ strict: false, logger: false }).compile(claimApi.components.schemas.Registered)(sheets[0]),
      true,
    )
    assert.equal((await file({ ...claim, detail: 'otro' }, claimKey)).status, 409)
    // Hojas distintas a la vez: números consecutivos, sin repetir ni saltar.
    const more = await Promise.all(
      Array.from({ length: 8 }, () => file({ ...claim, siteId: 'other' }).then(r => r.json())),
    )
    assert.deepEqual(
      more.map(s => Number(s.number.slice(5))).sort((a, b) => a - b),
      [2, 3, 4, 5, 6, 7, 8, 9],
    )
    // Lectura y respuesta: solo con el token del panel.
    const admin = {
      authorization: `Bearer ${signToken({ aud: apiAudience, sub: '1', role: 'admin' }, config.tokenSecret, 300)}`,
    }
    assert.equal((await fetch(claimsUrl)).status, 403)
    assert.equal((await fetch(claimsUrl, { headers: { authorization: 'Bearer wrong' } })).status, 403)
    const listed = await (await fetch(`${claimsUrl}?siteId=fixture`, { headers: admin })).json()
    assert.equal(listed.items.length, 1)
    assert.equal(listed.items[0].claim.service, claim.service)
    assert.equal('website' in listed.items[0].claim, false)
    const answer = (id, text, headers = admin) =>
      fetch(`${claimsUrl}/${id}/response`, {
        method: 'PUT',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      })
    assert.equal((await answer(sheets[0].id, 'Respuesta', {})).status, 403)
    assert.equal((await answer(randomUUID(), 'Respuesta')).status, 404)
    assert.equal((await answer(sheets[0].id, ' ')).status, 400)
    assert.equal((await answer(sheets[0].id, 'Respuesta')).status, 204)
    assert.equal((await answer(sheets[0].id, 'Otra')).status, 409)
    assert.equal(
      (await fetch(`${claimsUrl}/${sheets[0].id}`, { method: 'DELETE', headers: admin })).status,
      404,
      'el libro no se borra',
    )
    // Correos: primero la copia de cada hoja y después la respuesta; un fallo se reintenta.
    const claims = new ClaimRepository(pool, new Hasher(config.hashSecret))
    const mails = []
    while (await claims.mailOne(async mail => void mails.push(`${mail.what} ${mail.record.number.slice(5)}`)));
    assert.equal(mails.filter(m => m.startsWith('copy')).length, 9)
    assert.deepEqual(
      mails.filter(m => m.startsWith('answer')),
      ['answer 000001'],
    )
    assert.equal((await pool.query("SELECT count(*) FROM claim.records WHERE mail_state<>'sent'")).rows[0].count, '0')
    await file()
    assert.equal(
      await claims.mailOne(async () => {
        throw new Error('smtp down')
      }),
      true,
    )
    assert.equal(await claims.mailOne(async () => {}), false, 'el reintento espera su turno')
    assert.equal(
      (await pool.query("SELECT mail_attempts FROM claim.records WHERE mail_state='pending'")).rows[0].mail_attempts,
      1,
    )
    await app.close()
    app = undefined
    app = await createApp({ ...config, sites: [] })
    await app.listen(3202, '127.0.0.1')
    assert.equal((await send()).status, 503)
  } finally {
    await app?.close()
    await pool.end()
  }
})

test('asistente con PostgreSQL real: cada uso queda anotado, con su resultado y sin el texto de los mensajes', async () => {
  const { createServer } = await import('node:http')
  const pool = new pg.Pool({ connectionString: process.env.INQUIRY_DATABASE_URL })
  const thread = randomUUID()
  // Un asistente de mentira: anota con qué credencial lo llaman y responde como el de verdad.
  const seen = []
  let failing = false
  const agent = createServer((request, response) => {
    seen.push({ method: request.method, url: request.url, authorization: request.headers.authorization })
    const reply = (status, body) =>
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    request.resume().on('end', () => {
      if (failing) return reply(500, { detail: 'boom' })
      if (request.headers.authorization !== 'JWT permiso-de-minutos') return reply(401, { detail: 'unauthorized' })
      if (request.url === '/v1/conversations' && request.method === 'POST')
        return reply(201, { id: thread, createdAt: 'hoy' })
      if (request.url === '/v1/conversations')
        return reply(200, { conversations: [{ id: thread, createdAt: 'hoy', preview: null }] })
      if (request.url !== `/v1/conversations/${thread}/messages`) return reply(404, { detail: 'not_found' })
      reply(200, { id: thread, messages: [{ role: 'assistant', text: 'Listo.' }], saved: request.method === 'POST' })
    })
  })
  await new Promise(resolve => agent.listen(3203, '127.0.0.1', resolve))
  let app
  try {
    await migrate(pool)
    await migrate(pool)
    await pool.query('TRUNCATE assistant.audit')
    const config = readConfig({
      INQUIRY_CAPTURE_ENABLED: 'true',
      INQUIRY_DATABASE_URL: process.env.INQUIRY_DATABASE_URL,
      INQUIRY_HASH_SECRET: 'h'.repeat(40),
      INQUIRY_SITE_IDS: 'fixture',
      PLATFORM_TOKEN_SECRET: 't'.repeat(40),
      ASSISTANT_URL: 'http://127.0.0.1:3203',
    })
    app = await createApp(config)
    await app.listen(3202, '127.0.0.1')
    const base = 'http://127.0.0.1:3202/v1/assistant'
    const token = (claims = {}) =>
      signToken(
        { aud: apiAudience, sub: '7', role: 'editor', cms: 'permiso-de-minutos', ...claims },
        config.tokenSecret,
        300,
      )
    const ask = (path, { method = 'GET', body, claims } = {}) =>
      fetch(base + path, {
        method,
        headers: { authorization: `Bearer ${token(claims)}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      })
    assert.deepEqual(await (await ask('/status')).json(), { enabled: true })
    assert.equal((await ask('/conversations')).status, 200)
    assert.equal((await ask('/conversations', { method: 'POST' })).status, 201)
    assert.equal((await ask(`/conversations/${thread}/messages`)).status, 200)
    const sent = await ask(`/conversations/${thread}/messages`, {
      method: 'POST',
      body: { text: 'texto privado del editor', pageId: 12 },
    })
    assert.deepEqual(await sent.json(), { id: thread, messages: [{ role: 'assistant', text: 'Listo.' }], saved: true })
    // El asistente solo vio el permiso: nunca el token de la API ni otra credencial.
    assert.ok(seen.length === 4 && seen.every(call => call.authorization === 'JWT permiso-de-minutos'))

    assert.equal((await ask(`/conversations/${randomUUID()}/messages`)).status, 404)
    assert.equal(
      (await ask('/conversations', { claims: { sub: '8', role: 'admin', cms: 'permiso-caducado' } })).status,
      403,
    )
    failing = true
    const failed = await ask('/conversations')
    assert.deepEqual([failed.status, await failed.json()], [502, { code: 'assistant_failed' }])
    // Lo que no llega al asistente tampoco se anota: sin permiso, con cuerpo inválido.
    assert.equal((await ask('/conversations', { claims: { cms: undefined } })).status, 403)
    assert.equal((await ask(`/conversations/${thread}/messages`, { method: 'POST', body: { text: '' } })).status, 400)

    const rows = (
      await pool.query(
        'SELECT user_id, role, action, conversation_id, page_id, status, saved, duration_ms FROM assistant.audit ORDER BY id',
      )
    ).rows
    assert.deepEqual(
      rows.map(row => [row.user_id, row.role, row.action, row.status, row.saved]),
      [
        ['7', 'editor', 'list', 200, null],
        ['7', 'editor', 'create', 201, null],
        ['7', 'editor', 'read', 200, null],
        ['7', 'editor', 'message', 200, true],
        ['7', 'editor', 'read', 404, null],
        ['8', 'admin', 'list', 403, null],
        ['7', 'editor', 'list', 502, null],
      ],
    )
    assert.deepEqual([rows[3].conversation_id, rows[3].page_id], [thread, 12])
    assert.ok(rows.every(row => row.duration_ms >= 0))
    const dump = JSON.stringify((await pool.query('SELECT * FROM assistant.audit')).rows)
    assert.ok(!dump.includes('texto privado') && !dump.includes('permiso-de-minutos'), 'ni mensajes ni credenciales')

    // La constancia admite también las sugerencias.
    await pool.query("INSERT INTO assistant.audit(user_id, role, action) VALUES ('9', 'editor', 'suggest')")
    await pool.query("DELETE FROM assistant.audit WHERE action = 'suggest'")

    // Conservación: las anotaciones antiguas se borran con la misma regla que las consultas.
    const { AssistantAuditRepository } = await import('../dist/modules/assistant/assistant.repository.js')
    await pool.query("UPDATE assistant.audit SET at = now() - interval '40 days' WHERE action = 'list'")
    assert.equal(await new AssistantAuditRepository(pool).purge(30), 3)
    assert.equal((await pool.query('SELECT count(*) FROM assistant.audit')).rows[0].count, '4')

    // Una base sin la tabla de constancia no pasa por migrada.
    await pool.query('ALTER TABLE assistant.audit RENAME TO audit_damaged')
    await assert.rejects(migrate(pool), /Inconsistent schema/)
    assert.equal((await ask('/conversations')).status, 503, 'sin constancia no hay llamada')
    assert.equal(seen.length, 7)
    await pool.query('ALTER TABLE assistant.audit_damaged RENAME TO audit')
  } finally {
    await app?.close()
    await new Promise(resolve => agent.close(resolve))
    await pool.end()
  }
})

test('límites con PostgreSQL real: la cuenta es de todas las réplicas, las ventanas vencen y la tabla se limpia', async () => {
  const pool = new pg.Pool({ connectionString: process.env.INQUIRY_DATABASE_URL })
  try {
    await migrate(pool)
    const { Limits } = await import('../dist/core/limits.js')
    await pool.query('TRUNCATE limits.windows')
    const persistence = await pool.query("SELECT relpersistence FROM pg_class WHERE oid = 'limits.windows'::regclass")
    assert.equal(persistence.rows[0].relpersistence, 'u', 'sin registro de escritura: contar es barato')

    // Dos réplicas de la API comparten la cuenta de una misma clave.
    const one = new Limits(pool).limiter({ limit: 3 })
    const two = new Limits(pool).limiter({ limit: 3 })
    assert.deepEqual(
      [await one.allow('a'), await one.allow('a'), await two.allow('a'), await two.allow('a'), await one.allow('b')],
      [true, true, true, false, true],
    )

    // A la vez, desde las dos, nunca pasan más que el límite.
    const first = new Limits(pool).limiter({ limit: 5 })
    const second = new Limits(pool).limiter({ limit: 5 })
    const burst = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? first : second).allow('ráfaga')))
    assert.equal(burst.filter(Boolean).length, 5)

    // Vencida la ventana, la clave vuelve a empezar.
    const short = new Limits(pool).limiter({ limit: 1, windowMs: 300 })
    assert.equal(await short.allow('breve'), true)
    assert.equal(await new Limits(pool).limiter({ limit: 1, windowMs: 300 }).allow('breve'), false)
    await sleep(400)
    assert.equal(await new Limits(pool).limiter({ limit: 1, windowMs: 300 }).allow('breve'), true)

    // La limpieza borra solo lo vencido.
    await sleep(400)
    await new Limits(pool).purge()
    const left = (await pool.query('SELECT key FROM limits.windows ORDER BY key')).rows.map(row => row.key)
    assert.deepEqual(left, ['a', 'b', 'ráfaga'])

    // Los formularios usan ese límite: dos procesos de la API suman sus peticiones.
    const env = {
      INQUIRY_CAPTURE_ENABLED: 'true',
      INQUIRY_SITE_IDS: 'site-en',
      INQUIRY_ORIGINS: 'https://acme.example',
      INQUIRY_DATABASE_URL: process.env.INQUIRY_DATABASE_URL,
      INQUIRY_HASH_SECRET: 'h'.repeat(32),
      INQUIRY_RATE_LIMIT: '3',
    }
    const apps = [await createApp(readConfig(env)), await createApp(readConfig(env))]
    try {
      const statuses = []
      for (const index of [0, 1, 0, 1, 0]) {
        const reply = await apps[index]
          .getHttpAdapter()
          .getInstance()
          .inject({
            method: 'OPTIONS',
            url: '/v1/inquiries',
            headers: { origin: 'https://acme.example', 'access-control-request-method': 'POST' },
          })
        statuses.push(reply.statusCode)
      }
      assert.deepEqual(statuses, [204, 204, 204, 429, 429])
      const kept = (await pool.query("SELECT key FROM limits.windows WHERE key LIKE 'form:%'")).rows
      assert.equal(kept.length, 1)
      assert.match(kept[0].key, /^form:[0-9a-f]{64}$/, 'la clave es una huella, nunca la IP')
    } finally {
      for (const app of apps) await app.close()
    }

    // Las conexiones de la API llevan su tiempo máximo: una consulta colgada se corta sola.
    const { openPool } = await import('../dist/core/database.js')
    const guarded = openPool(readConfig(env))
    try {
      const settings = await guarded.query(
        "SELECT current_setting('statement_timeout') AS statement, current_setting('idle_in_transaction_session_timeout') AS idle",
      )
      assert.deepEqual(settings.rows[0], { statement: '10s', idle: '30s' })
      await assert.rejects(guarded.query('SELECT pg_sleep(12)'), /timeout/i)
    } finally {
      await guarded.end()
    }

    // Sin base de datos el límite sigue: decide la ventana del proceso.
    await pool.query('ALTER TABLE limits.windows RENAME TO windows_damaged')
    await assert.rejects(migrate(pool), /Inconsistent schema/)
    const alone = new Limits(pool).limiter({ limit: 1 })
    assert.deepEqual([await alone.allow('sola'), await alone.allow('sola')], [true, false])
    await pool.query('ALTER TABLE limits.windows_damaged RENAME TO windows')
  } finally {
    await pool.end()
  }
})

test('leads con PostgreSQL real: el CRM los lee una vez cada uno, en orden, con su tour de origen', async () => {
  const pool = new pg.Pool({ connectionString: process.env.INQUIRY_DATABASE_URL })
  let app
  try {
    await migrate(pool)
    await pool.query('TRUNCATE inquiry.requests CASCADE')
    const crmKey = 'c'.repeat(40)
    app = await createApp(
      readConfig({
        INQUIRY_CAPTURE_ENABLED: 'true',
        INQUIRY_SITE_IDS: 'site-en,site-es',
        INQUIRY_ORIGINS: 'https://acme.example',
        INQUIRY_DATABASE_URL: process.env.INQUIRY_DATABASE_URL,
        INQUIRY_HASH_SECRET: 'h'.repeat(32),
        INQUIRY_RATE_LIMIT: '1000',
        CRM_API_KEY: crmKey,
      }),
    )
    const source = { path: '/tours/cusco/', title: 'Cusco 7 días', tour: true }
    const send = (name, extra = {}, key = randomUUID()) =>
      app.inject({
        method: 'POST',
        url: '/v1/inquiries',
        headers: { origin: 'https://acme.example', 'idempotency-key': key },
        payload: { siteId: 'site-es', name, email: 'a@example.test', message: 'Hola', website: '', ...extra },
      })
    const leads = async (query = '') => {
      const response = await app.inject({ url: `/v1/leads${query}`, headers: { authorization: `Bearer ${crmKey}` } })
      assert.equal(response.statusCode, 200, response.body)
      return response.json()
    }
    const key = randomUUID()
    assert.equal((await send('uno', { source }, key)).statusCode, 202)
    assert.equal((await send('uno', { source }, key)).statusCode, 202)
    assert.equal((await send('uno', { source: { ...source, tour: false } }, key)).statusCode, 409)
    assert.equal((await send('dos')).statusCode, 202)
    assert.equal((await send('tres', { siteId: 'site-en' })).statusCode, 202)
    assert.deepEqual(await leads(), { version: '1', items: [], next: null, more: false }, 'margen de un minuto')

    // Dos con la misma fecha, y las tres dentro del mismo milisegundo: ninguna se repite ni se salta.
    await pool.query(`UPDATE inquiry.requests SET created_at = '2026-01-01T00:00:00.123456Z'::timestamptz
      + CASE WHEN payload->>'name' = 'uno' THEN interval '0' ELSE interval '3 microseconds' END`)
    const seen = []
    let page = await leads('?limit=1')
    assert.deepEqual([page.items[0].name, page.items[0].source], ['uno', source])
    for (;;) {
      seen.push(...page.items)
      if (!page.more) break
      page = await leads(`?limit=1&after=${page.next}`)
    }
    assert.deepEqual(seen.map(lead => lead.name).sort(), ['dos', 'tres', 'uno'])
    assert.equal(seen.find(lead => lead.name === 'dos').source, null)
    assert.deepEqual((await leads(`?after=${page.next}`)).next, page.next)
    assert.deepEqual(
      (await leads('?siteId=site-en')).items.map(lead => lead.name),
      ['tres'],
    )
  } finally {
    await app?.close()
    await pool.end()
  }
})

test('claves con PostgreSQL real: un administrador la crea, otra empresa la usa y al anularla deja de valer', async () => {
  const pool = new pg.Pool({ connectionString: process.env.INQUIRY_DATABASE_URL })
  let app
  try {
    await migrate(pool)
    await pool.query('TRUNCATE access.keys, access.uses, inquiry.requests CASCADE')
    const config = readConfig({
      INQUIRY_CAPTURE_ENABLED: 'true',
      INQUIRY_SITE_IDS: 'site-en,site-es',
      INQUIRY_DATABASE_URL: process.env.INQUIRY_DATABASE_URL,
      INQUIRY_HASH_SECRET: 'h'.repeat(32),
      PLATFORM_TOKEN_SECRET: 't'.repeat(40),
    })
    app = await createApp(config)
    const admin = `Bearer ${signToken({ aud: apiAudience, sub: '7', role: 'admin' }, config.tokenSecret, 300)}`
    const call = (authorization, method, url, payload, headers = {}) =>
      app.inject({ method, url, payload, headers: { authorization, ...headers } })
    const create = async extra => {
      const wanted = { name: 'Agencia Sur', scopes: ['leads:read', 'leads:write'], sites: ['site-es'], test: false }
      const made = await call(admin, 'POST', '/v1/keys', { ...wanted, rateLimit: 100, expiresInDays: null, ...extra })
      assert.equal(made.statusCode, 201, made.body)
      return made.json()
    }
    const { secret, item } = await create()
    const agency = `Bearer ${secret}`
    assert.ok(!JSON.stringify((await pool.query('SELECT * FROM access.keys')).rows).includes(secret.slice(-43)))
    assert.deepEqual((await call(agency, 'GET', '/v1/key')).json().item.sites, ['site-es'])

    const lead = { siteId: 'site-es', name: 'Ana', email: 'a@example.test', message: 'Hola' }
    const key = { 'idempotency-key': randomUUID() }
    const sent = await call(agency, 'POST', '/v1/leads', lead, key)
    assert.equal(sent.statusCode, 201, sent.body)
    assert.equal(
      (await call(agency, 'POST', '/v1/leads', lead, key)).json().id,
      sent.json().id,
      'un reintento no duplica',
    )
    assert.equal((await call(agency, 'POST', '/v1/leads', { ...lead, message: 'otro' }, key)).statusCode, 409)
    assert.equal((await call(agency, 'POST', '/v1/leads', { ...lead, siteId: 'site-en' }, key)).statusCode, 403)
    // Otra empresa con la misma clave de idempotencia envía un lead distinto.
    const other = await create({ name: 'Otra', sites: null })
    const second = await call(`Bearer ${other.secret}`, 'POST', '/v1/leads', lead, key)
    assert.notEqual(second.json().id, sent.json().id)
    await pool.query("UPDATE inquiry.requests SET created_at = now() - interval '2 minutes'")
    const read = (await call(agency, 'GET', '/v1/leads')).json()
    assert.deepEqual(read.items.map(({ partner }) => partner).sort(), ['Agencia Sur', 'Otra'])
    assert.equal((await pool.query('SELECT count(*) FROM inquiry.outbox')).rows[0].count, '2')

    const listed = (await call(admin, 'GET', '/v1/keys')).json().items
    assert.ok(listed.find(({ id }) => id === item.id).lastUsedAt)
    assert.ok(!('secret_hash' in listed[0]) && !JSON.stringify(listed).includes(secret.slice(-43)))
    assert.equal((await call(agency, 'GET', '/v1/keys')).statusCode, 403)
    assert.equal((await call(admin, 'DELETE', `/v1/keys/${item.id}`)).statusCode, 204)
    assert.equal((await call(admin, 'DELETE', `/v1/keys/${item.id}`)).statusCode, 404)
    assert.equal((await call(agency, 'GET', '/v1/key')).statusCode, 401, 'anulada')
    await pool.query("UPDATE access.keys SET expires_at = now() - interval '1 second' WHERE id = $1", [other.item.id])
    assert.equal((await call(`Bearer ${other.secret}`, 'GET', '/v1/key')).statusCode, 401, 'caducada')

    // Un programador del equipo: solo sus claves y su uso.
    const ana = `Bearer ${signToken({ aud: apiAudience, sub: '21', role: 'editor', api: 'own', name: 'Ana' }, config.tokenSecret, 300)}`
    const own = { name: 'Pruebas', scopes: ['leads:read'], sites: null, test: true, rateLimit: 100, expiresInDays: 30 }
    const dev = (await call(ana, 'POST', '/v1/keys', own)).json()
    assert.equal(dev.item.owner, 'Ana')
    assert.equal((await call(ana, 'POST', '/v1/keys', { ...own, test: false })).json().code, 'needs_admin')
    assert.deepEqual(
      (await call(ana, 'GET', '/v1/keys')).json().items.map(({ id }) => id),
      [dev.item.id],
    )
    assert.equal((await call(ana, 'DELETE', `/v1/keys/${other.item.id}`)).statusCode, 404)
    await call(`Bearer ${dev.secret}`, 'GET', '/v1/leads')
    for (let i = 0; i < 20; i++) await call(`Bearer ${dev.secret}`, 'POST', '/v1/leads', lead, key)
    for (let i = 0; i < 25; i++) await call('Bearer inventada', 'GET', '/v1/leads')
    // Se anota después de responder.
    await sleep(300)
    const uses = async who => (await call(who, 'GET', '/v1/keys/uses?days=1')).json()
    const everything = await uses(admin)
    const sentBySouth = everything.items.find(use => use.keyId === item.id && use.action === 'POST /v1/leads')
    assert.deepEqual([sentBySouth.name, sentBySouth.origins], ['Agencia Sur', 1])
    const readBySouth = everything.items.find(use => use.keyId === item.id && use.action === 'GET /v1/leads')
    assert.deepEqual([readBySouth.requests, readBySouth.records], [1, 2])
    assert.ok(
      everything.items.some(use => use.keyId === item.id && use.status === 401),
      'una clave anulada en uso',
    )
    assert.deepEqual(everything.signals.map(({ kind, count }) => [kind, count]).sort(), [
      ['denied', 20],
      ['guessing', 25],
    ])
    const hers = await uses(ana)
    assert.ok(hers.items.length === 2 && hers.items.every(use => use.owner === 'Ana'))
    assert.deepEqual(
      hers.signals.map(({ kind }) => kind),
      ['denied'],
    )
    const stored = JSON.stringify((await pool.query('SELECT * FROM access.uses')).rows)
    assert.ok(!stored.includes('127.0.0.1') && !stored.includes('ana'), 'ni direcciones ni contenido')
    assert.equal((await call(admin, 'DELETE', '/v1/keys/of/21')).statusCode, 204)
    assert.equal((await call(`Bearer ${dev.secret}`, 'GET', '/v1/key')).statusCode, 401)

    const { UsesRepository } = await import('../dist/modules/keys/uses.repository.js')
    await pool.query("UPDATE access.uses SET last_at = now() - interval '91 days' WHERE key_id = ''")
    assert.ok((await new UsesRepository(pool).purge(90)) >= 1)

    await pool.query('ALTER TABLE access.keys RENAME TO keys_damaged')
    await assert.rejects(migrate(pool), /Inconsistent schema/)
    await pool.query('ALTER TABLE access.keys_damaged RENAME TO keys')
  } finally {
    await app?.close()
    await pool.end()
  }
})
