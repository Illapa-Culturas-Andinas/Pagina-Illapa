import assert from 'node:assert/strict'
import test from 'node:test'
import { readConfig } from '../dist/modules/inquiry/config.js'
import { validateInquiry } from '../dist/modules/inquiry/contract.js'
import { InstanceLimiter } from '../dist/modules/inquiry/http.js'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { OutboxWorker } from '../dist/modules/inquiry/delivery.js'

test('closed runtime contract validates required fields, lengths and types', () => {
  const valid = { siteId: 'fixture', name: 'Example', email: 'example@example.invalid', message: 'Hello', website: '' }
  assert.equal(validateInquiry(valid), true)
  for (const invalid of [{ ...valid, extra: true }, { ...valid, email: 'invalid' }, { ...valid, name: ' ' }, { ...valid, message: 'a'.repeat(4001) }, { ...valid, siteId: 1 }, { ...valid, website: undefined }]) assert.equal(validateInquiry(invalid), false)
})

test('fail-closed configuration and disabled HTTP capture', async () => {
  assert.equal(readConfig({}).enabled, false)
  assert.throws(() => readConfig({ INQUIRY_CAPTURE_ENABLED: 'true' }))
  assert.throws(() => readConfig({ INQUIRY_ORIGINS: '*' }))
  assert.throws(() => readConfig({ INQUIRY_TRUSTED_PROXIES: 'true' }))
  assert.throws(() => readConfig({ INQUIRY_RETENTION_DAYS: '0' }))
  const app = await createApp(readConfig({}))
  try {
    const result = await app.inject({ method: 'POST', url: '/v1/inquiries', payload: {} })
    assert.equal(result.statusCode, 503)
    assert.deepEqual(result.json(), { code: 'capture_disabled' })
    assert.deepEqual((await app.inject('/v1/health')).json(), { status: 'ok', service: 'illapa-api' })
  } finally { await app.close() }
})

test('trusted proxies must be real addresses or bounded ranges, and the CMS database is refused', () => {
  const proxies = value => readConfig({ INQUIRY_TRUSTED_PROXIES: value }).trustedProxies
  assert.deepEqual(proxies('10.0.0.1,10.0.0.0/8,::1,fd00::/8'), ['10.0.0.1', '10.0.0.0/8', '::1', 'fd00::/8'])
  for (const value of ['192.0.2.999', '10.0.0.0/33', '10.0.0.0/0', '10.0.0.0/', '10.0.0.0/8/8', 'fd00::/129', ':::', 'abc', '1']) {
    assert.throws(() => proxies(value), value)
  }
  const cms = 'postgresql://cms:one@db.example.test:5432/illapa'
  for (const same of [cms, 'postgresql://api:two@DB.example.test/illapa?sslmode=require']) {
    assert.throws(() => readConfig({ DATABASE_URL: cms, INQUIRY_DATABASE_URL: same }), same)
  }
  readConfig({ DATABASE_URL: cms, INQUIRY_DATABASE_URL: 'postgresql://api:two@db.example.test:5432/illapa_inquiry' })
})

test('rate limiter denies overflow and capacity, resets expired windows', () => {
  const limiter = new InstanceLimiter(2, 1)
  assert.equal(limiter.allow('a', 0), true)
  assert.equal(limiter.allow('a', 0), true)
  assert.equal(limiter.allow('a', 0), false)
  assert.equal(limiter.allow('b', 0), false)
  assert.equal(limiter.allow('b', 60000), true)
})

test('worker sanitizes acquisition and rollback failures and releases connections', async () => {
  const adapter = { async deliver() {} }
  const connectionFailure = new OutboxWorker({ async connect() { throw new Error('private connection metadata') } }, adapter)
  await assert.rejects(connectionFailure.runOne(), { message: 'Inquiry worker unavailable' })
  let released = false
  const rollbackFailure = new OutboxWorker({ async connect() {
    return { async query() { throw new Error('private SQL metadata') }, release() { released = true } }
  } }, adapter)
  await assert.rejects(rollbackFailure.runOne(), { message: 'Inquiry worker unavailable' })
  assert.equal(released, true)
})
