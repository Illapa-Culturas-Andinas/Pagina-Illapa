import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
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

test('token de servicio: solo vale para su destinatario, sin alterar y hasta que caduca', async () => {
  const { signToken, verifyToken } = await import('../dist/token.js')
  const secret = 's'.repeat(40)
  const now = Date.UTC(2026, 0, 1)
  const token = signToken({ aud: 'api', sub: '7', role: 'admin' }, secret, 300, now)
  assert.equal(token.split('.').length, 3)
  const claims = verifyToken(token, secret, 'api', now)
  assert.deepEqual({ aud: claims.aud, sub: claims.sub, role: claims.role }, { aud: 'api', sub: '7', role: 'admin' })
  assert.equal(claims.exp, now / 1000 + 300)

  assert.equal(verifyToken(token, secret, 'cms', now), null, 'otro destinatario')
  assert.equal(verifyToken(token, 'x'.repeat(40), 'api', now), null, 'otro secreto')
  assert.equal(verifyToken(token, undefined, 'api', now), null, 'sin secreto, cerrado')
  assert.equal(verifyToken(token, 'corto', 'api', now), null)
  assert.ok(verifyToken(token, secret, 'api', now + 320_000), 'margen de reloj')
  assert.equal(verifyToken(token, secret, 'api', now + 331_000), null, 'caducado')

  // Cambiar los datos invalida la firma, aunque se reutilice la original.
  const [head, , sign] = token.split('.')
  const forged = Buffer.from(JSON.stringify({ aud: 'api', sub: '1', role: 'admin', exp: 9e9 })).toString('base64url')
  assert.equal(verifyToken(`${head}.${forged}.${sign}`, secret, 'api', now), null)
  // Ni otro algoritmo ni «none».
  const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')
  assert.equal(verifyToken(`${none}.${forged}.`, secret, 'api', now), null)
  for (const bad of ['', 'a.b', 'a.b.c.d', `${head}.%%%.${sign}`])
    assert.equal(verifyToken(bad, secret, 'api', now), null)
  assert.throws(() => signToken({ aud: 'api', sub: '7' }, 'corto', 300), /too short/)
})

test('firma de un aviso: ligada al cuerpo exacto, a su destinatario y a un minuto', async () => {
  const { signBody, verifyBody, webhookAudience } = await import('../dist/token.js')
  const secret = 's'.repeat(40)
  const now = Date.UTC(2026, 0, 1)
  const body = JSON.stringify({ event: 'content.changed', published: [] })
  const signature = signBody(body, secret, webhookAudience, 'cms', now)
  assert.equal(verifyBody(signature, body, secret, webhookAudience, now), true)
  assert.equal(verifyBody(signature, Buffer.from(body), secret, webhookAudience, now), true, 'también como bytes')
  assert.equal(verifyBody(signature, body + ' ', secret, webhookAudience, now), false, 'otro cuerpo')
  assert.equal(verifyBody(signature, body, secret, 'platform-api', now), false, 'otro destinatario')
  assert.equal(verifyBody(signature, body, 'x'.repeat(40), webhookAudience, now), false, 'otro secreto')
  assert.equal(verifyBody(signature, body, secret, webhookAudience, now + 100_000), false, 'pasado el minuto')
  assert.equal(verifyBody('', body, secret, webhookAudience, now), false)
})

test('política de contenido: origen, nonce irrepetible, guiones solo con nonce y cabecera en la petición', async () => {
  const { newNonce, originOf, scriptSource, withPolicy } = await import('../dist/csp.js')
  assert.equal(originOf('https://cms.example/admin?x=1'), 'https://cms.example')
  assert.deepEqual([originOf('no es una dirección'), originOf(''), originOf(undefined)], [null, null, null])
  const nonces = new Set(Array.from({ length: 50 }, newNonce))
  assert.equal(nonces.size, 50)
  assert.ok([...nonces].every(nonce => /^[A-Za-z0-9+/]{24}$/.test(nonce)))
  assert.equal(scriptSource('abc', false), "script-src 'self' 'nonce-abc' 'strict-dynamic'")
  assert.ok(scriptSource('abc', true).endsWith(" 'unsafe-eval'"))
  const original = new globalThis.Headers({ cookie: 'a=1' })
  const sent = withPolicy(original, "default-src 'self'")
  assert.deepEqual([sent.get('cookie'), sent.get('content-security-policy')], ['a=1', "default-src 'self'"])
  assert.equal(original.has('content-security-policy'), false, 'no toca las cabeceras recibidas')
})

test('límite compartido: cuenta en la base, la ventana del proceso va delante y un fallo no lo abre del todo', async () => {
  const { SharedLimiter } = await import('../dist/rate-limit.js')
  // Otra réplica ya gastó dos peticiones de esta clave: la base lo sabe, este proceso no.
  const counts = new Map([['visitante', 2]])
  const calls = []
  const query = async (text, values) => {
    calls.push([text, values])
    if (text.startsWith('DELETE')) return { rows: [], rowCount: 4 }
    counts.set(values[0], (counts.get(values[0]) ?? 0) + 1)
    return { rows: [{ count: counts.get(values[0]) }] }
  }
  const limiter = new SharedLimiter({ table: 'limits.windows', limit: 3, windowMs: 5000, query })
  assert.equal(await limiter.allow('visitante'), true, 'la tercera en total')
  assert.equal(await limiter.allow('visitante'), false, 'la cuarta la niega la base')
  assert.deepEqual(calls[0][1], ['visitante', 5000])
  assert.match(calls[0][0], /INSERT INTO limits\.windows .*ON CONFLICT \(key\) DO UPDATE .*RETURNING count/s)
  assert.equal(await limiter.allow('visitante'), false)
  const before = calls.length
  assert.equal(await limiter.allow('visitante'), false, 'agotada la ventana del proceso…')
  assert.equal(calls.length, before, '…ya no se escribe en la base')
  assert.equal(await limiter.allow('otra', 1), true)
  assert.equal(await limiter.allow('otra', 1), false, 'límite propio de la llamada')
  assert.equal(await limiter.purge(), 4)

  const errors = []
  const down = new SharedLimiter({
    table: 'rate_limit_windows',
    limit: 2,
    query: async () => {
      throw new Error('sin base')
    },
    failed: error => errors.push(error.message),
  })
  assert.deepEqual([await down.allow('k'), await down.allow('k'), await down.allow('k')], [true, true, false])
  assert.deepEqual(errors, ['sin base', 'sin base'])

  const alone = new SharedLimiter({ table: 'limits.windows', limit: 1, query: null })
  assert.deepEqual([await alone.allow('k'), await alone.allow('k'), await alone.purge()], [true, false, 0])
  assert.throws(() => new SharedLimiter({ table: 'x; DROP TABLE y', limit: 1, query }))
})

test('origen de una petición: la IP que añadió el último proxy de confianza', async () => {
  const { clientKey, trustedProxyHops } = await import('../dist/rate-limit.js')
  const chain = new globalThis.Headers({ 'x-forwarded-for': '6.6.6.6, 9.9.9.9, 10.0.0.1' })
  assert.deepEqual([clientKey(chain, 1), clientKey(chain, 2), clientKey(chain, 0)], ['10.0.0.1', '9.9.9.9', '10.0.0.1'])
  assert.deepEqual([clientKey(new globalThis.Headers(), 1), clientKey(undefined, 1)], ['direct', 'direct'])
  assert.deepEqual(
    [trustedProxyHops(undefined), trustedProxyHops('2'), trustedProxyHops('-3'), trustedProxyHops('x')],
    [1, 2, 0, 0],
  )
})
