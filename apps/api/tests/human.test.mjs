import assert from 'node:assert/strict'
import test from 'node:test'
import { readConfig } from '../dist/core/config.js'
import { HumanCheck } from '../dist/core/human.policy.js'

const origin = 'https://web.example.test'
const request = (token, from = origin) => ({ headers: { origin: from, 'turnstile-token': token } })
const good = { success: true, action: 'inquiry', hostname: 'web.example.test' }
const config = readConfig({ TURNSTILE_SECRET_KEY: 'secreto' }).turnstile

/** Comprobación contra un Cloudflare simulado que responde siempre lo mismo. */
function check(answer, status = 200) {
  const sent = []
  const human = new HumanCheck(config, undefined, async (url, init) => {
    sent.push({ url, body: Object.fromEntries(init.body) })
    if (answer instanceof Error) throw answer
    return { ok: status < 400, status, json: async () => answer }
  })
  return { human, sent }
}
const rejects = (promise, code, status) =>
  assert.rejects(promise, error => error.code === code && error.getStatus() === status)

test('sin clave la comprobación está desactivada', async () => {
  assert.equal(readConfig({}).turnstile, undefined)
  assert.equal(readConfig({ TURNSTILE_SECRET_KEY: ' ' }).turnstile, undefined)
  await new HumanCheck(undefined).assert(request(undefined), 'inquiry')
})

test('una prueba válida pasa, y a Cloudflare solo se le manda la prueba', async () => {
  const { human, sent } = check(good)
  await human.assert(request('prueba'), 'inquiry')
  assert.deepEqual(sent, [
    {
      url: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      body: { secret: 'secreto', response: 'prueba' },
    },
  ])
})

test('sin prueba, o con una desmedida, se rechaza sin llamar a Cloudflare', async () => {
  const { human, sent } = check(good)
  for (const token of [undefined, '', ['a', 'b'], 'a'.repeat(2049)])
    await rejects(human.assert(request(token), 'inquiry'), 'verification_failed', 403)
  assert.equal(sent.length, 0)
})

test('se rechaza una prueba falsa, usada, de otro formulario o de otra web', async () => {
  for (const [answer, status] of [
    [{ success: false, 'error-codes': ['timeout-or-duplicate'] }, 200],
    [{ success: false, 'error-codes': ['invalid-input-response'] }, 400],
    [{ success: false, 'error-codes': ['invalid-input-secret'] }, 200],
    [{ ...good, success: 'true' }, 200],
    [{ ...good, action: 'claim' }, 200],
    [{ ...good, hostname: 'otra.example.test' }, 200],
    [{ success: true }, 200],
  ])
    await rejects(check(answer, status).human.assert(request('prueba'), 'inquiry'), 'verification_failed', 403)
  await rejects(
    check({ ...good, hostname: undefined }).human.assert(request('p', ''), 'inquiry'),
    'verification_failed',
    403,
  )
})

test('si Cloudflare no responde, no se registra nada y se puede reintentar', async () => {
  for (const [answer, status] of [
    [new Error('red'), 200],
    [{}, 500],
  ])
    await rejects(check(answer, status).human.assert(request('prueba'), 'inquiry'), 'temporarily_unavailable', 503)
})
