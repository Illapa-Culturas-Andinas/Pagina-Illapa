// Cuentas del panel: quién manda sobre quién y que cada correo sea de quien lo usa.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import {
  assignPrincipal,
  deleteAccount,
  ensurePrincipal,
  outranks,
  protectAccounts,
  updateAccount,
} from '../src/collections/users/hierarchy.ts'
import { checkMailDomain, receivesMail, requireMailboxProof } from '../src/collections/users/mailbox.ts'

const principal = { id: 1, role: 'admin', principal: true, email: 'dueno@example.test' }
const admin = { id: 2, role: 'admin', email: 'admin@example.test' }
const editor = { id: 3, role: 'editor', email: 'editor@example.test' }

const before = { ...process.env }
beforeEach(() => {
  process.env.SMTP_HOST = 'mail.example.test'
  delete process.env.PRINCIPAL_ADMIN_EMAIL
})
afterEach(() => {
  process.env = { ...before }
})

test('permisos: el principal gestiona a todos; un administrador, a los editores y a sí mismo', () => {
  const may = (rule, user) => rule({ req: { user } })
  assert.equal(may(updateAccount, principal), true)
  assert.deepEqual(may(updateAccount, admin), { or: [{ role: { equals: 'editor' } }, { id: { equals: 2 } }] })
  assert.deepEqual(may(updateAccount, editor), { id: { equals: 3 } })
  assert.equal(may(updateAccount, null), false)
  assert.equal(may(deleteAccount, principal), true)
  assert.deepEqual(may(deleteAccount, admin), { role: { equals: 'editor' } })
  assert.equal(may(deleteAccount, editor), false)
  assert.equal(outranks(principal, admin), true)
  assert.equal(outranks(admin, editor), true)
  assert.equal(outranks(admin, principal), false)
  assert.equal(outranks(admin, { ...admin, id: 9 }), false)
  assert.equal(outranks(editor, editor), false)
})

/** Usuarios en memoria, con lo justo de la API local de Payload. */
function platform(users, { mailFails = false } = {}) {
  const log = []
  const links = []
  const matches = (user, where) =>
    Object.entries(where ?? {}).every(([key, { equals }]) => (user[key] ?? false) === equals)
  const payload = {
    logger: { warn: m => log.push(m), info: m => log.push(m), error: ({ msg }) => log.push(msg) },
    db: {
      beginTransaction: async () => 'tx',
      commitTransaction: async () => {},
      rollbackTransaction: async () => log.push('rollback'),
    },
    count: async () => ({ totalDocs: users.length }),
    find: async ({ where }) => ({ docs: users.filter(user => matches(user, where)) }),
    findByID: async ({ id }) => users.find(user => user.id === id),
    update: async ({ id, where, data }) => {
      for (const user of users) if (id ? user.id === id : matches(user, where)) Object.assign(user, data)
    },
    create: async ({ data }) => users.push({ id: 100 + users.length, ...data }),
    forgotPassword: async ({ data }) => {
      if (mailFails) throw new Error('sin servidor')
      links.push(data.email)
    },
  }
  return { payload, users, log, links }
}

test('nadie elimina al principal ni su propia cuenta', async () => {
  const { payload } = platform([principal, admin, editor])
  await assert.rejects(protectAccounts({ id: 1, req: { payload, user: admin } }), { status: 403 })
  await assert.rejects(protectAccounts({ id: 1, req: { payload, user: null } }), { status: 403 }, 'ni el sistema')
  await assert.rejects(protectAccounts({ id: 2, req: { payload, user: admin } }), { status: 403 })
  await protectAccounts({ id: 2, req: { payload, user: principal } })
})

test('la primera cuenta es la principal; las siguientes, no', async () => {
  const create = (users, data) =>
    assignPrincipal({ operation: 'create', data, req: { payload: platform(users).payload } })
  assert.deepEqual(await create([], { role: 'editor' }), { role: 'admin', principal: true })
  assert.deepEqual(await create([principal], { role: 'admin' }), { role: 'admin' })
})

test('PRINCIPAL_ADMIN_EMAIL crea la cuenta, envía el enlace y deja al anterior como administrador', async () => {
  const { payload, users, links, log } = platform([{ ...principal }, { ...editor }])
  await ensurePrincipal(payload)
  assert.equal(users.length, 2, 'sin la variable no hace nada')

  process.env.PRINCIPAL_ADMIN_EMAIL = ' Real@Example.test '
  delete process.env.SMTP_HOST
  await ensurePrincipal(payload)
  assert.equal(users.length, 2, 'sin correo, su dueño no podría entrar')

  process.env.SMTP_HOST = 'mail.example.test'
  await ensurePrincipal(payload)
  const created = users[2]
  assert.equal(created.email, 'real@example.test')
  assert.ok(created.principal && created.emailCodeEnabled && created.role === 'admin')
  assert.ok(created.password.length >= 40)
  assert.deepEqual(links, ['real@example.test'])
  assert.deepEqual([users[0].principal, users[0].role], [false, 'admin'])
  assert.ok(!JSON.stringify(log).includes(created.password))

  await ensurePrincipal(payload)
  assert.equal(users.length, 3, 'al reiniciar no se repite')
  assert.equal(links.length, 1)

  process.env.PRINCIPAL_ADMIN_EMAIL = editor.email
  await ensurePrincipal(payload)
  assert.deepEqual([users[1].principal, users[1].role, users[2].principal], [true, 'admin', false])
  assert.equal(links.length, 1, 'quien ya tiene cuenta conserva su contraseña')
})

test('un fallo al aplicar PRINCIPAL_ADMIN_EMAIL no impide arrancar', async () => {
  process.env.PRINCIPAL_ADMIN_EMAIL = 'real@example.test'
  const broken = platform([{ ...principal }])
  broken.payload.create = async () => Promise.reject(new Error('base'))
  await ensurePrincipal(broken.payload)
  assert.ok(broken.log.includes('rollback'))
  const mute = platform([{ ...principal }], { mailFails: true })
  await ensurePrincipal(mute.payload)
  assert.equal(mute.users.length, 2)
})

test('con PRINCIPAL_ADMIN_EMAIL, el correo del principal no se cambia desde el panel', async () => {
  const change = email =>
    assignPrincipal({ operation: 'update', data: { email }, originalDoc: principal, req: { payload: {} } })
  assert.deepEqual(await change('otro@example.test'), { email: 'otro@example.test' })
  process.env.PRINCIPAL_ADMIN_EMAIL = principal.email
  await assert.rejects(change('otro@example.test'), { status: 409 })
  assert.deepEqual(await change(principal.email), { email: principal.email })
})

const dns = ({ mx, a = 'ENODATA' }) => {
  const answer = value => async () => {
    if (typeof value === 'string') throw Object.assign(new Error(value), { code: value })
    return value
  }
  return { resolveMx: answer(mx), resolve4: answer(a), resolve6: answer('ENODATA') }
}

test('el dominio de un correo tiene que recibir mensajes', async () => {
  const ok = records => receivesMail('ana@dominio.test', dns(records))
  assert.equal(await ok({ mx: [{ exchange: 'mx.dominio.test', priority: 10 }] }), true)
  assert.equal(await ok({ mx: [{ exchange: '', priority: 0 }] }), false, 'declara que no acepta correo')
  assert.equal(await ok({ mx: 'ENOTFOUND' }), false, 'no existe')
  assert.equal(await ok({ mx: 'ENODATA' }), false, 'existe, sin correo ni dirección')
  assert.equal(await ok({ mx: 'ENODATA', a: ['203.0.113.1'] }), true, 'sin MX vale su dirección')
  assert.equal(await ok({ mx: 'ETIMEOUT' }), true, 'un DNS caído no impide trabajar')
  assert.equal(await ok({ mx: 'ENODATA', a: 'ESERVFAIL' }), true)
})

test('solo se comprueba un correo nuevo escrito por una persona', async () => {
  const check = checkMailDomain(dns({ mx: 'ENOTFOUND' }))
  const t = key => key
  const run = (data, more = {}) =>
    check({
      data,
      operation: 'create',
      originalDoc: undefined,
      req: { payloadAPI: 'REST', t, i18n: { t, language: 'es' } },
      ...more,
    })
  await assert.rejects(run({ email: 'ana@no-existe.test' }), { status: 400 })
  assert.ok(await run({ name: 'Ana' }))
  assert.ok(await run({ email: 'Ana@no-existe.test' }, { originalDoc: { email: 'ana@no-existe.test' } }))
  assert.ok(await run({ email: 'ana@no-existe.test' }, { req: { payloadAPI: 'local' } }))
  assert.ok(await run({ email: 'ana@no-existe.test' }, { operation: 'update' }), 'al elegir contraseña nueva')
  delete process.env.SMTP_HOST
  assert.ok(await run({ email: 'ana@no-existe.test' }))
})

test('la cuenta que crea o cambia un administrador valida su buzón al entrar', () => {
  const run = (operation, user, data, originalDoc) =>
    requireMailboxProof({ operation, data, originalDoc, req: { user } })
  const email = 'nuevo@example.test'
  const pending = { email, emailVerifiedAt: null, emailCodeEnabled: true }
  assert.deepEqual(run('create', admin, { email }), pending)
  assert.deepEqual(run('update', admin, { email }, editor), pending)
  assert.deepEqual(run('update', editor, { email }, editor), { email, emailVerifiedAt: null }, 'su propio correo')
  assert.deepEqual(run('update', admin, { name: 'x' }, editor), { name: 'x' })
  assert.deepEqual(run('create', null, { email }), { email }, 'la primera cuenta y la siembra')
  delete process.env.SMTP_HOST
  assert.deepEqual(run('create', admin, { email }), { email, emailVerifiedAt: null })
})
