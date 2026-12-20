import assert from 'node:assert/strict'
import test from 'node:test'
import { csv, withoutTrailingSlash } from '../dist/env.js'
import { FixedWindowLimiter } from '../dist/rate-limit.js'
import { bearerMatches, bearerToken, safeEqual } from '../dist/secret.js'
import { readSmtp, smtpTransport } from '../dist/smtp.js'

const secret = 'x'.repeat(32)

test('safeEqual solo acepta el mismo secreto, también con longitudes distintas', () => {
  assert.equal(safeEqual('abc', 'abc'), true)
  assert.equal(safeEqual('abc', 'abd'), false)
  assert.equal(safeEqual('abc', 'abcd'), false)
  assert.equal(safeEqual('', ''), true)
})

test('bearerMatches exige la cabecera Bearer con el secreto exacto', () => {
  assert.equal(bearerToken(`Bearer ${secret}`), secret)
  assert.equal(bearerToken('Basic abc'), '')
  assert.equal(bearerToken(null), '')
  assert.equal(bearerMatches(`Bearer ${secret}`, secret), true)
  assert.equal(bearerMatches(`Bearer ${secret}x`, secret), false)
  assert.equal(bearerMatches(`bearer ${secret}`, secret), false)
  assert.equal(bearerMatches(undefined, secret), false)
})

test('bearerMatches queda cerrado sin secreto o con uno demasiado corto', () => {
  assert.equal(bearerMatches('Bearer ', ''), false)
  assert.equal(bearerMatches('Bearer ', undefined), false)
  assert.equal(bearerMatches('Bearer corto', 'corto', 32), false)
  assert.equal(bearerMatches(`Bearer ${secret}`, secret, 32), true)
})

test('el limitador rechaza el exceso y el desborde de claves, y reinicia las ventanas vencidas', () => {
  const limiter = new FixedWindowLimiter({ limit: 2, capacity: 1 })
  assert.equal(limiter.allow('a', 0), true)
  assert.equal(limiter.allow('a', 0), true)
  assert.equal(limiter.allow('a', 0), false)
  assert.equal(limiter.allow('b', 0), false, 'sin sitio para otra clave')
  assert.equal(limiter.allow('b', 60_000), true, 'la ventana de «a» venció y deja sitio')
})

test('la ventana empieza con la primera petición de cada clave y admite un límite por llamada', () => {
  const limiter = new FixedWindowLimiter({ limit: 100, windowMs: 1000 })
  for (let index = 0; index < 3; index++) assert.equal(limiter.allow('ip', 0, 3), true)
  assert.equal(limiter.allow('ip', 999, 3), false)
  assert.equal(limiter.allow('otra', 999, 3), true)
  assert.equal(limiter.allow('ip', 1000, 3), true)
})

test('csv y withoutTrailingSlash limpian las variables de entorno', () => {
  assert.deepEqual(csv(' a, b ,,c '), ['a', 'b', 'c'])
  assert.deepEqual(csv(undefined), [])
  assert.equal(withoutTrailingSlash('http://cms:3001//'), 'http://cms:3001')
})

test('readSmtp: sin servidor no hay correo; el puerto 465 usa TLS directo', () => {
  assert.equal(readSmtp({}), null)
  const smtp = readSmtp({ SMTP_HOST: 'smtp.example.test', SMTP_USER: 'cuenta@example.test', SMTP_PASSWORD: 'p' })
  assert.deepEqual(smtp, {
    host: 'smtp.example.test',
    port: 587,
    user: 'cuenta@example.test',
    password: 'p',
    from: 'cuenta@example.test',
  })
  assert.deepEqual(smtpTransport(smtp), {
    host: 'smtp.example.test',
    port: 587,
    secure: false,
    auth: { user: 'cuenta@example.test', pass: 'p' },
  })
  const direct = smtpTransport(readSmtp({ SMTP_HOST: 'h', SMTP_PORT: '465' }))
  assert.equal(direct.secure, true)
  assert.equal(direct.auth, undefined)
})
