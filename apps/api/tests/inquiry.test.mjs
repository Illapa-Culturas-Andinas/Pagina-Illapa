import assert from 'node:assert/strict'
import test from 'node:test'
import { readConfig } from '../dist/core/config.js'
import { validateInquiry } from '../dist/modules/inquiry/inquiry.contract.js'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { OutboxWorker } from '../dist/modules/inquiry/inquiry.outbox.js'

test('el contrato cerrado valida en ejecución los campos obligatorios, las longitudes y los tipos', () => {
  const valid = { siteId: 'fixture', name: 'Example', email: 'example@example.invalid', message: 'Hello', website: '' }
  assert.equal(validateInquiry(valid), true)
  for (const invalid of [
    { ...valid, extra: true },
    { ...valid, email: 'invalid' },
    { ...valid, name: ' ' },
    { ...valid, message: 'a'.repeat(4001) },
    { ...valid, siteId: 1 },
    { ...valid, website: undefined },
  ])
    assert.equal(validateInquiry(invalid), false)
})

test('ante una configuración incompleta todo queda cerrado y la captura por HTTP, desactivada', async () => {
  assert.equal(readConfig({}).enabled, false)
  assert.throws(() => readConfig({ INQUIRY_CAPTURE_ENABLED: 'true' }))
  assert.throws(() => readConfig({ INQUIRY_ORIGINS: '*' }))
  assert.deepEqual(
    readConfig({ INQUIRY_ORIGINS: 'https://acme.example,https://acme.example/es' }).origins,
    ['https://acme.example'],
    'una web en una carpeta cuenta por su origen',
  )
  assert.throws(() => readConfig({ INQUIRY_TRUSTED_PROXIES: 'true' }))
  assert.throws(() => readConfig({ INQUIRY_RETENTION_DAYS: '0' }))
  const app = await createApp(readConfig({}))
  try {
    const result = await app.inject({ method: 'POST', url: '/v1/inquiries', payload: {} })
    assert.equal(result.statusCode, 503)
    assert.deepEqual(result.json(), { code: 'capture_disabled' })
    assert.deepEqual((await app.inject('/v1/health')).json(), { status: 'ok', service: 'api' })
  } finally {
    await app.close()
  }
})

test('los proxies de confianza son direcciones reales o rangos acotados, y la base del CMS se rechaza', () => {
  const proxies = value => readConfig({ INQUIRY_TRUSTED_PROXIES: value }).trustedProxies
  assert.deepEqual(proxies('10.0.0.1,10.0.0.0/8,::1,fd00::/8'), ['10.0.0.1', '10.0.0.0/8', '::1', 'fd00::/8'])
  for (const value of [
    '192.0.2.999',
    '10.0.0.0/33',
    '10.0.0.0/0',
    '10.0.0.0/',
    '10.0.0.0/8/8',
    'fd00::/129',
    ':::',
    'abc',
    '1',
  ]) {
    assert.throws(() => proxies(value), value)
  }
  const cms = 'postgresql://cms:one@db.example.test:5432/platform'
  for (const same of [cms, 'postgresql://api:two@DB.example.test/platform?sslmode=require']) {
    assert.throws(() => readConfig({ DATABASE_URL: cms, INQUIRY_DATABASE_URL: same }), same)
  }
  readConfig({ DATABASE_URL: cms, INQUIRY_DATABASE_URL: 'postgresql://api:two@db.example.test:5432/inquiry' })
})

test('el trabajo de entrega no filtra los fallos de conexión ni de reversión y libera las conexiones', async () => {
  const adapter = { async deliver() {} }
  const connectionFailure = new OutboxWorker(
    {
      async connect() {
        throw new Error('private connection metadata')
      },
    },
    adapter,
  )
  await assert.rejects(connectionFailure.runOne(), { message: 'Inquiry worker unavailable' })
  let released = false
  const rollbackFailure = new OutboxWorker(
    {
      async connect() {
        return {
          async query() {
            throw new Error('private SQL metadata')
          },
          release() {
            released = true
          },
        }
      },
    },
    adapter,
  )
  await assert.rejects(rollbackFailure.runOne(), { message: 'Inquiry worker unavailable' })
  assert.equal(released, true)
})

test('leer las consultas exige un token del panel de un administrador y devuelve solo los campos enviados', async () => {
  const { InquiryController } = await import('../dist/modules/inquiry/inquiry.controller.js')
  const { InquiryService } = await import('../dist/modules/inquiry/inquiry.service.js')
  const { ApiFault: InquiryFault } = await import('../dist/core/fault.js')
  const { readConfig } = await import('../dist/core/config.js')
  const { signToken, apiAudience } = await import('@platform/kernel/token')
  const secret = 't'.repeat(40)
  const sign = (claims, key = secret, now) => signToken({ aud: apiAudience, sub: '1', ...claims }, key, 300, now)
  const token = sign({ role: 'admin' })
  const store = {
    list: async (siteId, limit) => [
      {
        id: '1',
        siteId: siteId ?? 'illapa-es',
        name: 'Ana',
        email: 'ana@example.test',
        message: 'Hola',
        createdAt: '2026-12-13T00:00:00.000Z',
        limit,
      },
    ],
  }
  const request = authorization => ({ headers: authorization ? { authorization } : {} })
  const open = new InquiryController({ tokenSecret: secret }, new InquiryService(store))
  const refused = {
    'no header': undefined,
    'no token': 'Bearer',
    'not a token': 'Bearer wrong',
    'altered token': `Bearer ${token}x`,
    'token without scheme': token,
    'the secret itself': `Bearer ${secret}`,
    'an editor': `Bearer ${sign({ role: 'editor' })}`,
    'expired an hour ago': `Bearer ${sign({ role: 'admin' }, secret, Date.now() - 3_600_000)}`,
    'issued for another service': `Bearer ${sign({ role: 'admin', aud: 'cms-assistant' })}`,
    'signed with another secret': `Bearer ${sign({ role: 'admin' }, 'x'.repeat(40))}`,
  }
  for (const bad of Object.values(refused)) {
    await assert.rejects(open.list(request(bad)), error => error instanceof InquiryFault && error.getStatus() === 403)
  }
  const result = await open.list(request(`Bearer ${token}`), 'illapa-es', '5000')
  assert.equal(result.items[0].name, 'Ana')
  assert.equal(result.items[0].limit, 200, 'limit is capped')
  await assert.rejects(open.list(request(`Bearer ${token}`), '../etc'), error => error.getStatus() === 400)
  // Sin secreto configurado (o con uno corto) la lectura sigue cerrada, incluso con un token bien formado.
  await assert.rejects(
    new InquiryController({}, new InquiryService(store)).list(request(`Bearer ${token}`)),
    error => error.getStatus() === 403,
  )
  assert.equal(readConfig({ PLATFORM_TOKEN_SECRET: 'short' }).tokenSecret, undefined)
  assert.equal(readConfig({ PLATFORM_TOKEN_SECRET: secret }).tokenSecret, secret)
  assert.throws(() => readConfig({ PANEL_ORIGINS: 'cms.example.test' }), 'an origin needs its scheme')
  assert.deepEqual(readConfig({ PANEL_ORIGINS: 'https://cms.example.test' }).panelOrigins, ['https://cms.example.test'])
})

test('borrar una consulta exige un token del panel de un administrador y un identificador válido', async () => {
  const { InquiryController } = await import('../dist/modules/inquiry/inquiry.controller.js')
  const { InquiryService } = await import('../dist/modules/inquiry/inquiry.service.js')
  const { ApiFault: InquiryFault } = await import('../dist/core/fault.js')
  const { signToken, apiAudience } = await import('@platform/kernel/token')
  const secret = 't'.repeat(40),
    token = signToken({ aud: apiAudience, sub: '1', role: 'admin' }, secret, 300),
    id = '0f8fad5b-d9cb-469f-a165-70867728950e'
  const removed = []
  const store = {
    remove: async value => {
      removed.push(value)
      return value === id
    },
  }
  const controller = new InquiryController({ tokenSecret: secret }, new InquiryService(store))
  const request = authorization => ({ headers: authorization ? { authorization } : {} })
  await assert.rejects(
    controller.remove(request(), id),
    error => error instanceof InquiryFault && error.getStatus() === 403,
  )
  await assert.rejects(
    controller.remove(request(`Bearer ${token}`), '1; DROP TABLE'),
    error => error.getStatus() === 400,
  )
  await assert.rejects(
    controller.remove(request(`Bearer ${token}`), '0f8fad5b-d9cb-469f-a165-000000000000'),
    error => error.getStatus() === 404,
  )
  await controller.remove(request(`Bearer ${token}`), id)
  assert.deepEqual(removed, ['0f8fad5b-d9cb-469f-a165-000000000000', id], 'only well-formed ids reach the store')
})

test('aviso a ventas: solo con servidor y destinatarios configurados; el mensaje es texto plano', async () => {
  const { readMailConfig: readNotifyConfig } = await import('../dist/core/mail.client.js')
  const { inquiryMail } = await import('../dist/modules/inquiry/inquiry.mail.js')
  assert.equal(readNotifyConfig({}), undefined)
  assert.equal(readNotifyConfig({ SMTP_HOST: 'smtp.example.test' }), undefined, 'no recipients')
  assert.equal(readNotifyConfig({ INQUIRY_NOTIFY_TO: 'ventas@example.test' }), undefined, 'no server')
  const config = readNotifyConfig({
    SMTP_HOST: 'smtp.example.test',
    INQUIRY_NOTIFY_TO: 'ventas@example.test, no-es-correo, otra@example.test',
    SMTP_USER: 'cuenta@example.test',
  })
  assert.deepEqual(config.to, ['ventas@example.test', 'otra@example.test'])
  assert.equal(config.port, 587)
  assert.equal(config.from, 'cuenta@example.test')
  const mail = inquiryMail(
    {
      siteId: 'illapa-es',
      name: 'Ana\r\nBcc: intruso@example.test',
      email: 'ana@example.test',
      message: '<b>Hola</b>',
      website: '',
    },
    'id-1',
  )
  assert.equal(/[\r\n]/.test(mail.subject), false, 'no header injection through the name')
  assert.equal(mail.replyTo, 'ana@example.test')
  assert.ok(mail.text.includes('<b>Hola</b>'))
  assert.equal('html' in mail, false)
})
