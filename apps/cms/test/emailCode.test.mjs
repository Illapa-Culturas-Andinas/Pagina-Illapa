// Verificación en dos pasos por correo: el código sirve una vez, caduca y no se adivina.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codeAttempts, issueCode, redeemCode } from '../src/collections/users/emailCode.ts'
import {
  noteMailboxProof,
  requireSecondStep,
  totpCookie,
  twoFactorEndpoints,
  twoFactorRequired,
} from '../src/collections/users/twoFactor.ts'

const secret = 's'.repeat(32)

/** Tabla `login_codes` en memoria: entiende solo las sentencias de emailCode.ts y la del limitador. */
function table() {
  const rows = new Map()
  const live = row => row && row.until > Date.now()
  const query = async (text, [id, second, minutes] = []) => {
    if (text.startsWith('INSERT INTO rate_limit_windows')) return { rows: [{ count: 1 }] }
    if (text.startsWith('INSERT')) {
      rows.set(id, { digest: second, attempts: 0, until: Date.now() + minutes * 60_000 })
      return { rows: [] }
    }
    if (text.startsWith('UPDATE')) {
      const row = rows.get(id)
      if (!live(row) || row.attempts >= second) return { rows: [] }
      row.attempts++
      return { rows: [{ user_id: id }] }
    }
    if (text.includes('digest = $2')) {
      if (rows.get(id)?.digest !== second) return { rows: [] }
      rows.delete(id)
      return { rows: [{ user_id: id }] }
    }
    for (const [key, row] of rows) if (!live(row)) rows.delete(key)
    return { rows: [] }
  }
  return { rows, query }
}
const wrong = code => (code === '000000' ? '111111' : '000000')

test('un código sirve una vez, solo a su cuenta y solo para lo que se pidió', async () => {
  const { rows, query } = table()
  const code = await issueCode(query, secret, 7, 'login')
  assert.match(code, /^\d{6}$/)
  assert.ok(!JSON.stringify([...rows]).includes(code), 'se guarda la huella, no el código')
  assert.equal(await redeemCode(query, secret, 8, 'login', code), false, 'otra cuenta')
  assert.equal(await redeemCode(query, secret, 7, 'account', code), false, 'otro propósito')
  assert.equal(await redeemCode(query, secret, 7, 'login', code), true)
  assert.equal(await redeemCode(query, secret, 7, 'login', code), false, 'ya usado')
})

test('un código deja de valer al pedir otro, al caducar y tras cinco fallos', async () => {
  const { rows, query } = table()
  let first, second
  do {
    first = await issueCode(query, secret, 7, 'login')
    second = await issueCode(query, secret, 7, 'login')
  } while (first === second)
  assert.equal(await redeemCode(query, secret, 7, 'login', first), false)
  assert.equal(await redeemCode(query, secret, 7, 'login', 'abc'), false)
  assert.equal(await redeemCode(query, secret, 7, 'login', second), true)

  const expired = await issueCode(query, secret, 7, 'login')
  rows.get(7).until = Date.now() - 1
  assert.equal(await redeemCode(query, secret, 7, 'login', expired), false)

  const guessed = await issueCode(query, secret, 7, 'login')
  for (let i = 0; i < codeAttempts; i++)
    assert.equal(await redeemCode(query, secret, 7, 'login', wrong(guessed)), false)
  assert.equal(await redeemCode(query, secret, 7, 'login', guessed), false, 'agotado, ni el bueno vale')
})

function platform(account, { fail = false } = {}) {
  const mail = []
  const { query } = table()
  const user = { id: 7, email: 'ana@example.test', ...account }
  const payload = {
    secret,
    db: { pool: { query } },
    logger: { error() {} },
    findByID: async () => user,
    update: async ({ data }) => Object.assign(user, data),
    sendEmail: async message => {
      if (fail) throw new Error('sin servidor')
      mail.push(message)
    },
  }
  const req = (code, more = {}) => ({
    payload,
    payloadAPI: 'REST',
    context: {},
    user,
    headers: new Headers(code ? { cookie: `${totpCookie}=${code}` } : {}),
    json: async () => ({ code }),
    ...more,
  })
  const signIn = (code, more) => requireSecondStep({ req: req(code, more), user })
  const last = () => /\d{6}/.exec(mail.at(-1).text)[0]
  return { mail, req, signIn, last, user }
}

test('entrar con código por correo: el primer intento lo envía, el segundo entra', async () => {
  const off = platform({})
  assert.equal((await off.signIn()).id, 7, 'sin activar, basta la contraseña')
  assert.equal(off.mail.length, 0)

  const on = platform({ emailCodeEnabled: true })
  await assert.rejects(on.signIn(), { status: 401 })
  assert.equal(on.mail[0].to, 'ana@example.test')
  const code = on.last()
  await assert.rejects(on.signIn(wrong(code)), { status: 401 })
  assert.equal(on.mail.length, 1, 'un código erróneo no envía otro')
  assert.equal((await on.signIn(code)).id, 7)
  await assert.rejects(on.signIn(code), { status: 401 })

  // El enlace de contraseña nueva ya llegó a ese buzón; el propio servidor no tiene a quién preguntar.
  const reset = on.req()
  noteMailboxProof({ args: {}, operation: 'resetPassword', req: reset })
  assert.equal((await requireSecondStep({ req: reset, user: on.user })).id, 7)
  assert.equal((await on.signIn(undefined, { payloadAPI: 'local' })).id, 7)
})

test('si el correo no sale, no se entra', async () => {
  await assert.rejects(platform({ emailCodeEnabled: true }, { fail: true }).signIn(), { status: 503 })
})

test('TWO_FACTOR_REQUIRED la exige a todos y no arranca sin servidor de correo', async t => {
  assert.equal(twoFactorRequired({}), false)
  assert.equal(twoFactorRequired({ TWO_FACTOR_REQUIRED: 'true', SMTP_HOST: 'mail.example.test' }), true)
  assert.throws(() => twoFactorRequired({ TWO_FACTOR_REQUIRED: 'true' }), /SMTP_HOST/)
  const before = { ...process.env }
  t.after(() => {
    process.env = before
  })
  Object.assign(process.env, { TWO_FACTOR_REQUIRED: 'true', SMTP_HOST: 'mail.example.test' })
  const everyone = platform({})
  await assert.rejects(everyone.signIn(), { status: 401 })
  assert.equal(everyone.mail.length, 1)
})

test('activarla y desactivarla exige el código recibido, y solo a la propia cuenta', async t => {
  const before = { ...process.env }
  t.after(() => {
    process.env = before
  })
  const run = (path, req) => twoFactorEndpoints.find(endpoint => endpoint.path === path).handler(req)
  const { req, last, user } = platform({ id: 9 })
  delete process.env.SMTP_HOST
  assert.deepEqual(await (await run('/email-code', req())).json(), { available: false, required: false })
  await assert.rejects(run('/email-code/send', req()), { status: 503 })
  process.env.SMTP_HOST = 'mail.example.test'
  await assert.rejects(async () => run('/email-code', { ...req(), user: null }), { status: 401 })
  await run('/email-code/send', req())
  await assert.rejects(run('/email-code/enable', req(wrong(last()))), { status: 400 })
  await run('/email-code/enable', req(last()))
  assert.equal(user.emailCodeEnabled, true)
  await assert.rejects(run('/email-code/disable', req(last())), { status: 400 }, 'el mismo código no sirve otra vez')
  await run('/email-code/send', req())
  await run('/email-code/disable', req(last()))
  assert.equal(user.emailCodeEnabled, false)
})
