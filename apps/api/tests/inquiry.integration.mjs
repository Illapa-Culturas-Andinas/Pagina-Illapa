import assert from 'node:assert/strict'
import process from 'node:process'
import test from 'node:test'
import pg from 'pg'
import { randomUUID } from 'node:crypto'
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

// The suite restarts listeners on one mandated port. Do not reuse sockets from a closed server.
const fetch = (url, init = {}) => globalThis.fetch(url, { ...init, headers: { ...init.headers, connection: 'close' } })

test('real HTTP/PostgreSQL: negative requests, durable capture, races, outbox and disposable rollback', async () => {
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
    // A damaged or foreign database never reports a successful upgrade.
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
    // Restart with strict rate; spoofed XFF must not bypass the socket IP bucket.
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
    // Database failure must never acknowledge or expose SQL/body/configuration.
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
    // A future adapter must abort: actual timeout leaves a durable retry, never a false delivery.
    const timeoutWorker = new OutboxWorker(pool, {
      deliver(_id, _body, signal) {
        return new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(new Error('test timeout')), { once: true }),
        )
      },
    })
    assert.equal(await timeoutWorker.runOne(), true)
    assert.equal((await pool.query("SELECT attempts FROM inquiry.outbox WHERE state='retry'")).rows[0].attempts, 1)
    // Recovery after a failed attempt is auditable.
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
