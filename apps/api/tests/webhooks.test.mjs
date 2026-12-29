import assert from 'node:assert/strict'
import test from 'node:test'
import { signBody, webhookAudience } from '@platform/kernel/token'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'
import { setLog } from '../dist/core/log.js'
import { indexNowPayload } from '../dist/modules/webhooks/indexnow.client.js'
import { WebhooksService } from '../dist/modules/webhooks/webhooks.service.js'

const secret = 's'.repeat(40)

test('aviso a buscadores (IndexNow): solo con clave, por https y para direcciones del propio sitio', () => {
  const urls = ['https://acme.example/tours/a/', 'https://otro.example/x/', 'https://acme.example/tours/a/']
  assert.deepEqual(indexNowPayload('https://acme.example', urls, 'clave-de-prueba-123'), {
    host: 'acme.example',
    key: 'clave-de-prueba-123',
    keyLocation: 'https://acme.example/indexnow.txt',
    urlList: ['https://acme.example/tours/a/'],
  })
  const folder = indexNowPayload(
    'https://acme.example/es/',
    ['https://acme.example/es/a/', 'https://acme.example/b/'],
    'clave-de-prueba-123',
  )
  assert.equal(folder.keyLocation, 'https://acme.example/es/indexnow.txt')
  assert.deepEqual(folder.urlList, ['https://acme.example/es/a/'], 'solo lo de su carpeta')
  assert.equal(indexNowPayload('https://acme.example', urls, null), null, 'sin clave no se avisa')
  assert.equal(indexNowPayload('http://localhost:3000', ['http://localhost:3000/a/'], 'clave-de-prueba-123'), null)
  assert.equal(indexNowPayload('no-es-una-url', urls, 'clave-de-prueba-123'), null)
  assert.equal(readConfig({ INDEXNOW_KEY: 'corta' }).indexNowKey, undefined)
  assert.equal(readConfig({ INDEXNOW_KEY: ' clave-de-prueba-123 ' }).indexNowKey, 'clave-de-prueba-123')
})

test('el contenido cambió: cada web descarta su caché (con reintentos) y los buscadores reciben lo publicado', async () => {
  const calls = []
  let failures = 2
  const request = async (url, init) => {
    calls.push({ url, authorization: init.headers.Authorization, body: init.body && JSON.parse(init.body) })
    if (url.startsWith('http://web-es') && failures-- > 0) throw new Error('sin respuesta')
    return { ok: !url.startsWith('http://web-pt') }
  }
  const warnings = []
  setLog({ info() {}, error() {}, warn: (fields, message) => warnings.push({ ...fields, message }) })
  try {
    const config = readConfig({
      WEB_REVALIDATE_URLS: 'http://web-en:3000/, http://web-es:3000, http://web-pt:3000',
      REVALIDATE_SECRET: secret,
      INDEXNOW_KEY: 'clave-de-prueba-123',
    })
    await new WebhooksService(config, { request, pauseMs: 1 }).contentChanged({
      event: 'content.changed',
      published: [
        { siteUrl: 'https://acme.example', urls: ['https://acme.example/tours/a/'] },
        { siteUrl: 'http://localhost:3000', urls: ['http://localhost:3000/b/'] },
      ],
    })
  } finally {
    setLog(null)
  }
  const to = prefix => calls.filter(call => call.url.startsWith(prefix))
  assert.equal(to('http://web-en:3000/api/revalidate/').length, 1)
  assert.equal(to('http://web-es').length, 3, 'reintenta hasta que la web responde')
  assert.equal(to('http://web-pt').length, 3, 'tres intentos y se rinde')
  assert.ok(to('http://web').every(call => call.authorization === `Bearer ${secret}`))
  assert.equal(warnings.length, 1)
  assert.deepEqual(warnings[0], { web: 'http://web-pt:3000', message: 'web did not confirm the content notice' })
  const engines = to('https://api.indexnow.org')
  assert.equal(engines.length, 1, 'solo el sitio servido por https')
  assert.deepEqual(engines[0].body.urlList, ['https://acme.example/tours/a/'])

  // Sin secreto de las webs ni clave de buscadores no se llama a nadie.
  calls.length = 0
  await new WebhooksService(readConfig({ WEB_REVALIDATE_URLS: 'http://web-en:3000' }), { request }).contentChanged({
    event: 'content.changed',
    published: [{ siteUrl: 'https://acme.example', urls: ['https://acme.example/a/'] }],
  })
  assert.equal(calls.length, 0)
  assert.throws(() => readConfig({ WEB_REVALIDATE_URLS: 'web-en:3000' }), 'cada web necesita su dirección completa')
})

test('un aviso solo entra firmado por el CMS, sobre el cuerpo exacto y con la forma del contrato', async () => {
  const app = await createApp(readConfig({ PLATFORM_TOKEN_SECRET: secret }))
  const server = app.getHttpAdapter().getInstance()
  const send = (body, signature) =>
    server.inject({
      method: 'POST',
      url: '/v1/webhooks/content',
      headers: { 'content-type': 'application/json', ...(signature ? { 'x-platform-signature': signature } : {}) },
      payload: body,
    })
  const sign = (body, key = secret, audience = webhookAudience, now) => signBody(body, key, audience, 'cms', now)
  try {
    const body = JSON.stringify({ event: 'content.changed', published: [] })
    assert.equal((await send(body)).statusCode, 403, 'sin firma')
    assert.equal((await send(body, 'no-es-una-firma')).statusCode, 403)
    assert.equal((await send(body, sign(body, 'x'.repeat(40)))).statusCode, 403, 'otro secreto')
    assert.equal((await send(body, sign(body, secret, 'platform-api'))).statusCode, 403, 'firmado para otro servicio')
    assert.equal(
      (await send(body, sign(body, secret, webhookAudience, Date.now() - 600_000))).statusCode,
      403,
      'caducado',
    )
    const other = JSON.stringify({
      event: 'content.changed',
      published: [{ siteUrl: 'https://x.example', urls: ['https://x.example/'] }],
    })
    assert.equal((await send(other, sign(body))).statusCode, 403, 'la firma de otro cuerpo no sirve')

    const accepted = await send(body, sign(body))
    assert.equal(accepted.statusCode, 202)
    assert.deepEqual(accepted.json(), { version: '1', accepted: true })

    for (const bad of [
      { event: 'otro', published: [] },
      { event: 'content.changed' },
      { event: 'content.changed', published: [{ siteUrl: 'https://x.example', urls: [] }] },
    ]) {
      const text = JSON.stringify(bad)
      const response = await send(text, sign(text))
      assert.equal(response.statusCode, 400)
      assert.deepEqual(response.json(), { code: 'invalid_request' })
    }
  } finally {
    await app.close()
  }
  // Sin secreto configurado, cerrado.
  const closed = await createApp(readConfig({}))
  try {
    const body = JSON.stringify({ event: 'content.changed', published: [] })
    const response = await closed
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: 'POST',
        url: '/v1/webhooks/content',
        headers: { 'content-type': 'application/json', 'x-platform-signature': sign(body) },
        payload: body,
      })
    assert.equal(response.statusCode, 403)
  } finally {
    await closed.close()
  }
})
