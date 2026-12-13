import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Sites } from '../src/collections/Sites.ts'
import { Users } from '../src/collections/Users.ts'
import { Media } from '../src/collections/Media.ts'

const admin = { id: 1, collection: 'users', role: 'administrator' }
const member = { id: 2, collection: 'users', role: 'member' }
const req = (user, current = user) => ({
  user, context: {},
  payload: {
    findByID: async () => current,
    db: {
      beginTransaction: async () => 'tx',
      commitTransaction: async () => {},
      rollbackTransaction: async () => {},
      sessions: { tx: { db: { execute: async () => ({ rows: current?.role === 'administrator' ? [{ capability: 'sites.manage' }] : [] }) } } },
    },
  },
})

test('Sites resolves live authority on every operation', async () => {
  for (const operation of ['read', 'create', 'update', 'delete']) {
    assert.equal(await Sites.access[operation]({ req: req(null) }), false)
    assert.equal(await Sites.access[operation]({ req: req(member) }), false)
    assert.equal(await Sites.access[operation]({ req: req(admin) }), true)
    assert.equal(await Sites.access[operation]({ req: req(admin, member) }), false)
    assert.equal(await Sites.access[operation]({ req: req(admin, null) }), false)
  }
})

test('public first registration cannot bypass the write guard', async () => {
  await assert.rejects(() => Users.hooks.beforeChange[0]({ operation: 'create', data: { email: 'known@example.test', role: 'administrator' }, req: req(null) }), /provisioning required/)
  assert.equal(await Users.access.create({ req: req(null) }), false)
  assert.equal(await Users.access.create({ req: req(member) }), false)
})

test('members have only their own profile and cannot self-promote', async () => {
  assert.deepEqual(await Users.access.read({ req: req(member) }), { id: { equals: 2 } })
  assert.deepEqual(await Users.access.update({ req: req(member) }), { id: { equals: 2 } })
  const role = Users.fields.find(field => field.name === 'role')
  assert.equal(await role.access.update({ req: req(member) }), false)
  assert.equal(await role.access.create({ req: req(member) }), false)
})

test('site identifier, international market and hostname validation', () => {
  const siteId = Sites.fields.find(field => field.name === 'siteId')
  const market = Sites.fields.find(field => field.name === 'market')
  const domains = Sites.fields.find(field => field.name === 'domains')
  const hostname = domains.fields.find(field => field.name === 'hostname')
  for (const value of ['illapa-en', 'illapa-es', 'site2']) assert.equal(siteId.validate(value), true)
  for (const value of ['EN', 'en_us', 'a--', 'es/a']) assert.notEqual(siteId.validate(value), true)
  assert.equal(market.defaultValue, 'global')
  for (const value of ['global', 'PE', 'GB']) assert.equal(market.validate(value), true)
  for (const value of ['us', 'world', '']) assert.notEqual(market.validate(value), true)
  assert.equal(hostname.validate('example.com'), true)
  for (const value of ['https://example.com', 'Example.com', 'example.com/path', 'localhost']) assert.notEqual(hostname.validate(value), true)
})

test('site ID is immutable and domains remain pending', async () => {
  // Async since TER-34: activation is attested inside the same hook.
  const change = Sites.hooks.beforeChange[0]
  await assert.rejects(async () => change({ operation: 'update', originalDoc: { siteId: 'site-a' }, data: { siteId: 'site-b' } }), /immutable/)
  await assert.rejects(async () => change({ operation: 'create', data: { domains: [{ verificationStatus: 'verified' }] } }), /not available/)
})

test('Media requires membership and rejects native mutations for every role', async () => {
  assert.equal(await Media.access.read({ req: req(null) }), false)
  for (const operation of ['create','update','delete']) for (const user of [null, member, admin]) {
    assert.equal(await Media.access[operation]({ req: req(user) }), false)
    assert.throws(() => Media.hooks.beforeOperation[0]({ operation, args: { overrideAccess: true } }))
  }
})

test('HU-00: la URL del frontend solo cambia tras comprobar la web en la misma petición', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('no debe consultarse ninguna web') })
  const noDatabase = user => ({ user, payload: { db: new Proxy({}, { get() { throw new Error('no debe usarse la base de datos') } }) } })
  const fieldMessage = pattern => error => pattern.test(error.data?.errors?.[0]?.message ?? '') && error.data.errors[0].path === 'frontendUrl' && error.status === 400
  const stored = { siteId: 'illapa-es', frontendUrl: 'http://localhost:3000', frontendBasePath: '/es/' }
  const field = Sites.fields.find(candidate => candidate.name === 'frontendUrl')
  assert.equal(field.label, 'URL del frontend')
  assert.equal(field.required, undefined)
  for (const value of [null, undefined, '', 'http://localhost:3000', 'https://www.illapa.example']) assert.equal(field.validate(value), true)
  for (const value of ['http://www.illapa.example', 'http://localhost:3000/es/', 'https://192.168.1.10']) assert.equal(typeof field.validate(value), 'string')

  // El hook existente sigue siendo el primero; el de la URL va después.
  const [, guard] = Sites.hooks.beforeChange
  const [verify] = Sites.hooks.beforeOperation
  assert.equal(Sites.hooks.beforeChange.length, 2)

  // Sin la URL en los datos, o con el mismo origen, no se consulta ni la web ni la base.
  const other = { name: 'Otro nombre' }
  assert.equal(await guard({ operation: 'update', data: other, originalDoc: stored, req: noDatabase(admin) }), other)
  assert.deepEqual(await guard({ operation: 'update', data: { frontendUrl: ' http://LOCALHOST:3000/ ' }, originalDoc: stored, req: noDatabase(admin) }), { frontendUrl: 'http://localhost:3000', frontendBasePath: '/es/' })
  assert.deepEqual(await guard({ operation: 'update', data: { frontendUrl: '' }, originalDoc: { siteId: 'illapa-es', frontendUrl: null }, req: noDatabase(admin) }), { frontendUrl: null, frontendBasePath: null })
  assert.deepEqual(await guard({ operation: 'create', data: { siteId: 'illapa-es', frontendUrl: null }, req: noDatabase(null) }), { siteId: 'illapa-es', frontendUrl: null, frontendBasePath: null })
  for (const args of [{ data: other, id: 1 }, { id: 1 }, { data: { frontendUrl: undefined }, id: 1 }]) {
    assert.equal(await verify({ operation: 'update', args, req: noDatabase(admin) }), args)
  }
  const reading = { data: { frontendUrl: 'https://www.illapa.example' } }
  assert.equal(await verify({ operation: 'read', args: reading, req: noDatabase(admin) }), reading)

  // Un cambio que no se comprobó en esta petición (Local API, edición masiva) se rechaza.
  for (const change of [
    { operation: 'update', data: { frontendUrl: 'https://www.illapa.example' }, originalDoc: stored },
    { operation: 'update', data: { frontendUrl: 'http://localhost:3000' }, originalDoc: { siteId: 'illapa-es', frontendUrl: null } },
    { operation: 'create', data: { siteId: 'illapa-es', frontendUrl: 'http://localhost:3000' } },
  ]) await assert.rejects(guard({ ...change, req: noDatabase(admin) }), error => /comprobar la web/.test(error.message) && error.status === 400)
  await assert.rejects(verify({ operation: 'update', args: { data: { frontendUrl: 'http://localhost:3000' }, where: {} }, req: noDatabase(admin) }),
    error => /edición masiva/.test(error.message) && error.status === 400)
  await assert.rejects(verify({ operation: 'update', args: { data: { frontendUrl: null }, where: {} }, req: noDatabase(admin) }), /edición masiva/)

  // El formato se rechaza con un mensaje del campo, antes de cualquier consulta.
  for (const frontendUrl of ['http://www.illapa.example', 'http://localhost:3000/es/', 'https://a:b@www.illapa.example', 'https://10.0.0.1', 7]) {
    await assert.rejects(verify({ operation: 'update', args: { id: 1, data: { frontendUrl } }, req: noDatabase(admin) }), fieldMessage(/./))
    await assert.rejects(guard({ operation: 'update', data: { frontendUrl }, originalDoc: stored, req: noDatabase(admin) }), fieldMessage(/./))
  }
  await assert.rejects(verify({ operation: 'update', args: { id: 1, data: { frontendUrl: 'http://www.illapa.example' } }, req: noDatabase(admin) }), fieldMessage(/https/))

  // Vaciar no consulta la web; sin sesión o sin sites.manage tampoco se consulta.
  const clearing = { id: 1, data: { frontendUrl: '' } }
  assert.equal(await verify({ operation: 'update', args: clearing, req: noDatabase(admin) }), clearing)
  const anonymous = { id: 1, data: { frontendUrl: 'http://localhost:3000' } }
  assert.equal(await verify({ operation: 'update', args: anonymous, req: noDatabase(null) }), anonymous)
  await assert.rejects(guard({ operation: 'update', data: anonymous.data, originalDoc: { siteId: 'illapa-es', frontendUrl: null }, req: noDatabase(null) }), error => error.status === 400)
  await assert.rejects(verify({ operation: 'update', args: { id: 1, data: { frontendUrl: 'http://localhost:3000' } }, req: req(member) }), error => error.status === 403)
  await assert.rejects(verify({ operation: 'create', args: { data: { siteId: 'illapa-es', frontendUrl: 'http://localhost:3000' } }, req: req(member) }), error => error.status === 403)
  await assert.rejects(guard({ operation: 'update', data: { frontendUrl: null }, originalDoc: stored, req: noDatabase(null) }), error => error.status === 403)
  assert.equal(fetch.mock.callCount(), 0)
})

test('HU-01: la ruta base del frontend nunca se toma del cliente y un sitio sin ella vuelve a comprobarse', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('no debe consultarse ninguna web') })
  const noDatabase = user => ({ user, payload: { db: new Proxy({}, { get() { throw new Error('no debe usarse la base de datos') } }) } })
  const stored = { siteId: 'illapa-es', frontendUrl: 'http://localhost:3000', frontendBasePath: '/es/' }
  const field = Sites.fields.find(candidate => candidate.name === 'frontendBasePath')
  assert.equal(field.label, 'Ruta base en el frontend')
  assert.equal(field.admin.readOnly, true)
  assert.equal(field.required, undefined)
  const [, guard] = Sites.hooks.beforeChange

  // Sin URL en los datos, la ruta base enviada se descarta y se conserva la guardada.
  assert.deepEqual(await guard({ operation: 'update', data: { name: 'Otro', frontendBasePath: '/pt/' }, originalDoc: stored, req: noDatabase(admin) }), { name: 'Otro' })
  assert.deepEqual(await guard({ operation: 'create', data: { siteId: 'illapa-es', frontendBasePath: '/pt/' }, req: noDatabase(admin) }), { siteId: 'illapa-es' })
  // Con la misma URL (el formulario reenvía todos los campos) vale la guardada, no la enviada.
  for (const frontendBasePath of ['/pt/', '', null, undefined, 7]) {
    assert.deepEqual(await guard({ operation: 'update', data: { frontendUrl: 'http://localhost:3000', frontendBasePath }, originalDoc: stored, req: noDatabase(admin) }),
      { frontendUrl: 'http://localhost:3000', frontendBasePath: '/es/' })
  }
  // Sin URL no hay ruta base, se envíe lo que se envíe.
  assert.deepEqual(await guard({ operation: 'create', data: { siteId: 'illapa-es', frontendUrl: '', frontendBasePath: '/pt/' }, req: noDatabase(null) }),
    { siteId: 'illapa-es', frontendUrl: null, frontendBasePath: null })
  assert.deepEqual(await guard({ operation: 'update', data: { frontendUrl: null, frontendBasePath: '/pt/' }, originalDoc: { siteId: 'illapa-es', frontendUrl: null, frontendBasePath: null }, req: noDatabase(admin) }),
    { frontendUrl: null, frontendBasePath: null })
  // Un sitio registrado antes de HU-01 (URL sin ruta base): sin una comprobación en esta petición
  // la misma URL no escribe ninguna ruta base (la del cliente tampoco); la comprobación la exige `verifyFrontendUrl`.
  for (const frontendBasePath of [undefined, null, '']) {
    const legacy = { siteId: 'illapa-es', frontendUrl: 'http://localhost:3000', ...(frontendBasePath === undefined ? {} : { frontendBasePath }) }
    assert.deepEqual(await guard({ operation: 'update', data: { name: 'Otro', frontendUrl: 'http://localhost:3000', frontendBasePath: '/es/' }, originalDoc: legacy, req: noDatabase(admin) }),
      { name: 'Otro', frontendUrl: 'http://localhost:3000', frontendBasePath: null })
    const other = { name: 'Otro nombre' }
    assert.equal(await guard({ operation: 'update', data: other, originalDoc: legacy, req: noDatabase(admin) }), other)
  }
  assert.equal(fetch.mock.callCount(), 0)
})
