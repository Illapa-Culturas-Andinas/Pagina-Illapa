// Cuentas del panel: quién manda sobre quién y que cada correo sea de quien lo usa.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import {
  assignPrincipal,
  createAccount,
  deleteAccount,
  ensurePrincipal,
  protectAccounts,
  readAccount,
  updateAccount,
} from '../src/collections/users/hierarchy.ts'
import { Areas } from '../src/collections/areas/index.ts'
import { eligibleSites, fitArea } from '../src/collections/users/area.ts'
import {
  discardPassword,
  inviteAccount,
  invitationEndpoints,
  ownPasswordOnly,
} from '../src/collections/users/invitation.ts'
import { emailChangeEndpoints, emailFields, emailOnlyByLink } from '../src/collections/users/emailChange.ts'
import { checkMailDomain, receivesMail, requireMailboxProof } from '../src/collections/users/mailbox.ts'
import { requireApproval } from '../src/collections/pages/hooks.ts'
import { outranks } from '../src/shared/access.ts'
import { platformToken } from '../src/shared/platform.ts'

const principal = { id: 1, role: 'admin', principal: true, email: 'dueno@example.test' }
const admin = { id: 2, role: 'admin', email: 'admin@example.test' }
const editor = { id: 3, role: 'editor', email: 'editor@example.test' }
// En la sesión, el área llega como documento.
const lead = { id: 4, role: 'lead', area: { id: 7 }, sites: [1, 2], email: 'jefa@example.test' }
const member = { id: 5, role: 'editor', area: 7, sites: [1] }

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
  assert.deepEqual(may(updateAccount, admin), { or: [{ role: { in: ['lead', 'editor'] } }, { id: { equals: 2 } }] })
  assert.deepEqual(may(updateAccount, editor), { id: { equals: 3 } })
  assert.equal(may(updateAccount, null), false)
  assert.equal(may(deleteAccount, principal), true)
  assert.deepEqual(may(deleteAccount, admin), { role: { in: ['lead', 'editor'] } })
  assert.equal(may(deleteAccount, editor), false)
  assert.equal(outranks(principal, admin), true)
  assert.equal(outranks(admin, editor), true)
  assert.equal(outranks(admin, principal), false)
  assert.equal(outranks(admin, { ...admin, id: 9 }), false)
  assert.equal(outranks(editor, editor), false)
})

test('permisos: un jefe de área gestiona a los editores de la suya y ve a toda su gente', () => {
  const may = (rule, user) => rule({ req: { user } })
  const mine = { and: [{ role: { equals: 'editor' } }, { area: { equals: 7 } }] }
  assert.deepEqual(may(updateAccount, lead), { or: [mine, { id: { equals: 4 } }] })
  assert.deepEqual(may(deleteAccount, lead), mine)
  assert.deepEqual(may(readAccount, lead), { or: [{ area: { equals: 7 } }, { id: { equals: 4 } }] })
  assert.deepEqual(may(readAccount, member), { id: { equals: 5 } })
  assert.equal(may(readAccount, admin), true)
  assert.equal(may(readAccount, null), false)
  assert.deepEqual(
    [principal, admin, lead, editor, null].map(user => may(createAccount, user)),
    [true, true, true, false, false],
  )

  assert.equal(outranks(lead, member), true)
  assert.equal(outranks(admin, lead), true)
  for (const target of [lead, { ...lead, id: 9 }, { ...member, area: 8 }, editor, admin, principal])
    assert.equal(outranks(lead, target), false)
  const orphan = { ...lead, area: null }
  assert.equal(outranks(orphan, editor), false, 'sin área no manda sobre quien tampoco la tiene')
  assert.equal(may(deleteAccount, orphan), false)
  assert.equal(may(createAccount, orphan), false)
})

test('cada cuenta encaja en su área', async () => {
  const payload = { findByID: async ({ id }) => ({ id, sites: id === 7 ? [1, 2] : [{ id: 3 }] }) }
  const t = key => key
  const fit = (data, { user = admin, originalDoc } = {}) =>
    fitArea({
      data,
      originalDoc,
      operation: originalDoc ? 'update' : 'create',
      req: { user, payload, t, i18n: { t, language: 'es' } },
    })
  const forced = await fit({ role: 'admin', area: 8, sites: [2, 3] }, { user: lead })
  assert.deepEqual(forced, { role: 'editor', area: 7, sites: [2] }, 'un jefe solo da de alta editores suyos')
  assert.deepEqual((await fit({}, { user: lead })).sites, [1, 2], 'sin elegir sitios, todos')
  assert.deepEqual((await fit({ role: 'lead', area: 7, sites: [1] })).sites, [1, 2], 'el jefe, siempre todos')
  await assert.rejects(fit({ role: 'lead' }), { status: 400 })
  assert.equal((await fit({ role: 'admin' }, { originalDoc: lead })).area, null)
  assert.deepEqual(await fit({ role: 'editor', sites: [9] }), { role: 'editor', sites: [9] }, 'sin área, como antes')
  assert.deepEqual((await fit({ area: 8 }, { originalDoc: member })).sites, [3], 'al cambiar de área')
  assert.deepEqual((await fit({ name: 'x' }, { originalDoc: member })).sites, [1])
  assert.equal(await fit(undefined), undefined)

  const eligible = (user, data) => eligibleSites({ data, req: { user, payload } })
  assert.deepEqual(await eligible(lead, { area: 8 }), { id: { in: [1, 2] } })
  assert.deepEqual(await eligible(admin, { area: 8 }), { id: { in: [3] } })
  assert.equal(await eligible(admin, {}), true)
})

test('áreas: cada persona ve la suya, y un cambio de sitios llega a su gente o no se guarda', async () => {
  const read = user => Areas.access.read({ req: { user } })
  assert.equal(read(admin), true)
  assert.deepEqual(read(member), { id: { equals: 7 } })
  assert.deepEqual(read(editor), { id: { equals: 0 } })
  assert.equal(read(null), false)

  const refit = Areas.hooks.afterChange.find(({ name }) => name === 'refitPeople')
  const run = async (operation, errors = []) => {
    const calls = []
    const context = {}
    const update = async args => {
      calls.push([args.collection, args.where, args.req.context.skipActivity])
      return { docs: [], errors }
    }
    const result = refit({ doc: { id: 7 }, operation, req: { context, payload: { update } } })
    await result.finally(() => assert.equal(context.skipActivity, undefined, 'el cambio del área sí se registra'))
    return calls
  }
  assert.deepEqual(await run('update'), [['users', { area: { equals: 7 } }, true]])
  assert.deepEqual(await run('create'), [])
  await assert.rejects(run('update', [{ message: 'no' }]))
})

test('un jefe aprueba páginas, pero para la API no es administrador', async () => {
  const site = { findByID: async () => ({ requireReview: true }) }
  const publish = user => requireApproval({ data: { _status: 'published', site: 1 }, req: { user, payload: site } })
  assert.equal((await publish(lead)).reviewRequested, false)
  await assert.rejects(publish(member), { status: 403 })

  process.env.PLATFORM_TOKEN_SECRET = 's'.repeat(40)
  const role = user => JSON.parse(Buffer.from(platformToken(user).split('.')[1], 'base64url')).role
  assert.deepEqual([admin, lead, member].map(role), ['admin', 'editor', 'editor'])
})

/** Usuarios en memoria, con lo justo de la API local de Payload. */
function platform(users, { mailFails = false } = {}) {
  const log = []
  const links = []
  const mail = []
  const matches = (user, where) =>
    Object.entries(where ?? {}).every(([key, { equals }]) => (user[key] ?? false) === equals)
  const payload = {
    logger: { warn: m => log.push(m), info: m => log.push(m), error: ({ msg }) => log.push(msg) },
    db: {
      beginTransaction: async () => 'tx',
      updateOne: async ({ id, data }) => Object.assign(users.find(user => user.id === id) ?? {}, data),
      pool: { query: async () => ({ rows: [{ count: 1 }] }) },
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
    sendEmail: async message => {
      if (mailFails) throw new Error('sin servidor')
      links.push(message.to)
      mail.push(message)
    },
  }
  return { payload, users, log, links, mail }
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

test('si el principal cambia su correo, PRINCIPAL_ADMIN_EMAIL no crea otro al reiniciar', async () => {
  process.env.PRINCIPAL_ADMIN_EMAIL = principal.email
  const { payload, users } = platform([{ ...principal }, { ...admin }])
  await ensurePrincipal(payload)
  assert.equal(users[0].principalSource, principal.email, 'también en una cuenta anterior a este registro')
  users[0].email = 'nuevo@example.test'
  await ensurePrincipal(payload)
  assert.equal(users.length, 2)
  assert.equal(users[0].principal, true)

  process.env.PRINCIPAL_ADMIN_EMAIL = admin.email
  await ensurePrincipal(payload)
  assert.deepEqual([users[0].principal, users[0].principalSource], [false, null])
  assert.deepEqual([users[1].principal, users[1].principalSource], [true, admin.email], 'otro valor sí se aplica')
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

const tokenIn = message => /#([a-f0-9]{48})/.exec(message.text)[1]

test('el alta descarta la contraseña que se escriba y envía a su dueño un enlace', async () => {
  const site = platform([{ ...principal }, { ...editor }])
  const req = { payload: site.payload, user: principal, payloadAPI: 'REST', i18n: { language: 'es' } }
  const create = more => {
    const args = { data: { email: 'ana@example.test', password: 'la-que-puso-el-admin' } }
    return discardPassword({ args, operation: 'create', req: { ...req, ...more } }).data.password
  }
  assert.match(create(), /^[\w-]{43}$/)
  assert.equal(create({ payloadAPI: 'local' }), 'la-que-puso-el-admin', 'la siembra')
  assert.equal(create({ user: null }), 'la-que-puso-el-admin', 'la primera cuenta de la plataforma')

  const doc = { ...editor, name: '<b>Ana</b>' }
  await inviteAccount({ doc, operation: 'create', req })
  const [first] = site.mail
  assert.equal(first.to, editor.email)
  assert.equal(site.users[1].resetPasswordToken, tokenIn(first))
  assert.ok(Date.parse(site.users[1].resetPasswordExpiration) > Date.now() + 71 * 3_600_000)
  assert.ok(!first.html.includes('<b>'), 'el nombre no se interpreta como HTML')
  assert.match(first.text, /admin\/crear-contrasena#/)

  await inviteAccount({ doc, previousDoc: doc, operation: 'update', req })
  assert.equal(site.mail.length, 1, 'un cambio cualquiera no envía nada')
  await inviteAccount({ doc, previousDoc: { ...doc, email: 'mal@example.test' }, operation: 'update', req })
  assert.notEqual(tokenIn(site.mail[1]), tokenIn(first), 'al corregir el correo, el enlace anterior deja de valer')

  delete process.env.SMTP_HOST
  assert.equal(create(), 'la-que-puso-el-admin', 'sin correo, la pone el administrador')
  await inviteAccount({ doc, operation: 'create', req })
  assert.equal(site.mail.length, 2)
  process.env.SMTP_HOST = 'mail.example.test'
  const mute = platform([{ ...editor }], { mailFails: true })
  await assert.rejects(inviteAccount({ doc, operation: 'create', req: { ...req, payload: mute.payload } }), {
    status: 503,
  })
})

test('nadie escribe la contraseña de otra persona', () => {
  const run = (user, originalDoc) =>
    ownPasswordOnly({
      data: { password: 'x'.repeat(12) },
      operation: 'update',
      originalDoc,
      req: { user, payloadAPI: 'REST' },
    })
  assert.throws(() => run(principal, editor), { status: 403 })
  assert.ok(run(editor, editor))
  assert.ok(run(null, undefined), 'el formulario del enlace')
})

test('reenviar la invitación, solo a quien depende de uno', async () => {
  const site = platform([{ ...principal }, { ...admin }, { ...editor }])
  const resend = invitationEndpoints.find(endpoint => endpoint.path === '/:id/invite').handler
  const run = (user, id) =>
    resend({ payload: site.payload, user, payloadAPI: 'REST', routeParams: { id }, context: {} })
  site.payload.findByID = async ({ id }) => site.users.find(user => String(user.id) === String(id))
  assert.equal((await run(admin, 3)).status, 200)
  assert.equal((await run(principal, 2)).status, 200)
  assert.deepEqual(site.links, [editor.email, admin.email])
  await assert.rejects(run(admin, 1), { status: 403 })
  await assert.rejects(run(admin, 2), { status: 403 })
  await assert.rejects(run(editor, 3), { status: 403 })
  await assert.rejects(run(null, 3), { status: 401 })
})

test('el formulario del enlace guarda la contraseña sin abrir sesión', async () => {
  const site = platform([{ ...editor, sessions: ['a'] }])
  const handler = path => invitationEndpoints.find(endpoint => endpoint.path === path).handler
  const run = (path, body) => {
    const context = {}
    const req = { payload: site.payload, headers: new Headers(), context, json: async () => body }
    return handler(path)(req)
  }
  site.payload.find = async ({ where }) => ({
    docs: where.resetPasswordToken?.equals === 'bueno' ? [site.users[0]] : [],
  })
  site.payload.resetPassword = async ({ data, req }) => {
    assert.equal(req.context.passwordOnly, true)
    if (data.token !== 'bueno') throw Object.assign(new Error('Token'), { status: 403 })
    if (data.password.length < 12) throw Object.assign(new Error('corta'), { status: 400 })
    return { token: 'jwt-que-no-sale', user: site.users[0] }
  }
  assert.equal((await (await run('/password/check', { token: 'bueno' })).json()).email, editor.email)
  await assert.rejects(run('/password/check', { token: 'malo' }), { status: 410 })
  await assert.rejects(run('/password/check', {}), { status: 410 })
  await assert.rejects(run('/password/set', { token: 'malo', password: 'x'.repeat(12) }), { status: 410 })
  await assert.rejects(run('/password/set', { password: 'x'.repeat(12) }), { status: 410 })
  await assert.rejects(run('/password/set', { token: 'bueno', password: 'corta' }), { status: 400 })
  const saved = await run('/password/set', { token: 'bueno', password: 'x'.repeat(12) })
  assert.deepEqual(await saved.json(), { saved: true })
  assert.deepEqual(site.users[0].sessions, [])
})

test('el correo de una cuenta en uso no se escribe: ni el propio ni el de otra persona', () => {
  const used = { ...editor, emailVerifiedAt: '2026-01-01' }
  const { update } = emailFields[0].access
  const may = (user, doc) => update({ req: { user }, id: doc.id, doc })
  const save = (user, originalDoc, more) =>
    emailOnlyByLink({ data: { email: 'x@example.test' }, operation: 'update', originalDoc, req: { user, ...more } })
  for (const [user, doc] of [
    [principal, principal],
    [editor, editor],
    [principal, used],
  ]) {
    assert.equal(may(user, doc), false)
    assert.throws(() => save(user, doc), { status: 403 })
  }
  assert.equal(may(principal, editor), true, 'sin estrenar se corrige y sale otra invitación')
  assert.ok(save(principal, editor))
  assert.ok(save(principal, used, { payloadAPI: 'local' }))
  delete process.env.SMTP_HOST
  assert.equal(may(editor, editor), true, 'sin servidor de correo no hay enlace')
})

test('pedir un cambio de correo: permisos, código y comprobaciones antes de enviar nada', async () => {
  const used = { ...editor, emailVerifiedAt: '2026-01-01' }
  const site = platform([{ ...principal }, { ...admin }, used])
  site.payload.findByID = async ({ id }) => site.users.find(user => String(user.id) === String(id))
  const [request, cancel] = emailChangeEndpoints.map(endpoint => endpoint.handler)
  const ask = (user, id, body, handler = request) =>
    handler({ payload: site.payload, user, routeParams: { id }, context: {}, json: async () => body })
  await assert.rejects(ask(null, 3, {}), { status: 401 })
  await assert.rejects(ask(admin, 1, { email: 'x@example.test' }), { status: 403 })
  await assert.rejects(ask(editor, 2, { email: 'x@example.test' }), { status: 403 })
  await assert.rejects(ask(editor, 2, {}, cancel), { status: 403 })
  for (const email of [
    undefined,
    'x',
    'a@b',
    'a b@example.test',
    'a@example.test,b@example.test',
    '"<b>"@example.test',
  ])
    await assert.rejects(ask(admin, 3, { email }), { status: 400 })
  await assert.rejects(ask(admin, 3, { email: editor.email.toUpperCase() }), { status: 400 }, 'el que ya tiene')
  delete process.env.SMTP_HOST
  await assert.rejects(ask(admin, 3, { email: 'x@example.test' }), { status: 503 })
  assert.deepEqual(site.mail, [])
  assert.equal(used.pendingEmail, undefined)
  await ask(admin, 3, {}, cancel)
  assert.equal(used.pendingEmail, null)
})

test('el enlace del cambio guarda correo y contraseña a la vez; el propio pide además la actual', async () => {
  const change = async (own, current) => {
    const user = { ...editor, pendingEmail: 'nuevo@example.test', pendingEmailOwn: own, sessions: ['a'] }
    const site = platform([user])
    const seen = {}
    site.payload.find = async ({ where }) => {
      if (!where.pendingEmailToken) return { docs: [] }
      seen.token = where.pendingEmailToken.equals
      return { docs: [user] }
    }
    site.payload.login = async ({ data, req }) => {
      seen.login = { ...data, passwordCheck: req.context.passwordCheck }
      if (data.password !== 'la-actual')
        throw Object.assign(new Error('no'), { status: 401, name: 'AuthenticationError' })
    }
    const call = (path, body) =>
      invitationEndpoints
        .find(endpoint => endpoint.path === path)
        .handler({ payload: site.payload, headers: new Headers(), context: {}, json: async () => body })
    const shown = await (await call('/password/check', { token: 'permiso' })).json()
    await call('/password/set', { token: 'permiso', password: 'x'.repeat(12), current })
    return { user, seen, shown, mail: site.mail }
  }
  const other = await change(false)
  assert.deepEqual(other.shown, { email: 'nuevo@example.test', change: true, current: false })
  assert.equal(other.seen.login, undefined)
  assert.match(other.seen.token, /^[a-f0-9]{64}$/, 'en la base solo hay una huella')
  assert.deepEqual([other.user.email, other.user.pendingEmail, other.user.sessions], ['nuevo@example.test', null, []])
  assert.ok(other.user.emailVerifiedAt && other.user.emailCodeEnabled)
  assert.deepEqual(
    other.mail.map(({ to }) => to),
    [editor.email],
    'se avisa al correo anterior',
  )

  await assert.rejects(change(true, 'otra'), { status: 400 })
  const own = await change(true, 'la-actual')
  assert.deepEqual(own.seen.login, { email: editor.email, password: 'la-actual', passwordCheck: true })
  assert.equal(own.user.email, 'nuevo@example.test')
})
