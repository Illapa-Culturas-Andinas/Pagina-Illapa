import assert from 'node:assert/strict'
import test from 'node:test'
import { apiAudience, signToken } from '@platform/kernel/token'
import { Limits } from '../dist/core/limits.js'
import { KeysController, OwnKeyController } from '../dist/modules/keys/keys.controller.js'
import { KeyGuard } from '../dist/modules/keys/keys.guard.js'
import { hashOf, idOf, newKey } from '../dist/modules/keys/keys.secret.js'
import { installUsesGate } from '../dist/modules/keys/uses.gate.js'
import { against, fails, guardWith, reply, request, sites } from './integrations.mjs'

test('una clave se reconoce por su forma y nunca se repite', () => {
  const live = newKey(false)
  assert.match(live.key, /^api_live_[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/)
  assert.match(newKey(true).key, /^api_test_/)
  assert.equal(idOf(live.key), live.id)
  assert.notEqual(newKey(false).key, live.key)
  for (const bad of [
    '',
    live.id,
    live.key + 'x',
    live.key.slice(0, -1),
    live.key.replace('live', 'otra'),
    ` ${live.key}`,
  ])
    assert.equal(idOf(bad), null)
})

test('la puerta exige una clave válida, su permiso y su mercado', async () => {
  const { guard, keyed, used } = guardWith({
    agencia: { scopes: ['content:read'], sites: ['site-es'] },
    todo: { scopes: ['content:read', 'leads:read'] },
  })
  const caller = await guard.admit(keyed.agencia, reply(), 'content:read')
  assert.equal(caller.name, 'agencia')
  assert.deepEqual(used, [caller.id])
  await assert.rejects(guard.admit(keyed.agencia, reply(), 'leads:read'), fails('insufficient_scope', 403))
  assert.deepEqual(guard.sites(caller), ['site-es'])
  assert.throws(() => guard.sites(caller, 'site-en'), fails('site_denied', 403))
  const all = await guard.admit(keyed.todo, reply())
  assert.deepEqual([guard.sites(all), guard.sites(all, 'site-en')], [sites, ['site-en']])
  // El identificador de una clave buena con otro secreto no abre nada.
  const forged = keyed.agencia.headers.authorization.slice(7, -43) + 'A'.repeat(43)
  for (const bad of [undefined, 'x', newKey(false).key, forged])
    await assert.rejects(guard.admit(request(bad), reply()), fails('invalid_key', 401))
})

test('cada clave tiene su límite, y quien prueba claves deja de poder hacerlo', async () => {
  const { guard, keyed } = guardWith({ poca: { rateLimit: 2 }, otra: {} })
  await guard.admit(keyed.poca, reply())
  await guard.admit(keyed.poca, reply())
  const limited = reply()
  await assert.rejects(guard.admit(keyed.poca, limited), fails('rate_limited', 429))
  assert.equal(limited.sent['Retry-After'], '60')
  await guard.admit(keyed.otra, reply())
  const tries = []
  for (let i = 0; i < 31; i++) tries.push(await guard.admit(request('x'), reply()).catch(error => error.code))
  assert.deepEqual([tries[0], tries[29], tries[30]], ['invalid_key', 'invalid_key', 'rate_limited'])
  await guard.admit(keyed.otra, reply())
})

test('la clave del CRM en la configuración sigue leyendo leads; sin base, las demás no se pueden comprobar', async () => {
  const crmKey = 'c'.repeat(40)
  const guard = new KeyGuard({ sites, crmKey }, null, new Limits())
  assert.equal((await guard.admit(request(crmKey), reply(), 'leads:read')).id, 'crm')
  await assert.rejects(guard.admit(request(crmKey), reply(), 'leads:write'), fails('insufficient_scope', 403))
  await assert.rejects(guard.admit(request(newKey(false).key), reply()), fails('capture_disabled', 503))
})

test('no poder anotar el uso no impide atender; no poder comprobar la clave, sí', async () => {
  const { guard, keyed, keys } = guardWith({ agencia: {} })
  keys.used = async () => Promise.reject(new Error('sin escritura'))
  await guard.admit(keyed.agencia, reply())
  keys.active = async () => Promise.reject(new Error('sin base'))
  await assert.rejects(guard.admit(keyed.agencia, reply()), fails('temporarily_unavailable', 503))
})

test('quien tiene una clave puede ver qué le permite', async () => {
  const { guard, keyed } = guardWith({ agencia: { scopes: ['leads:write'], test: true } })
  const body = await new OwnKeyController(guard).read(keyed.agencia, reply())
  assert.equal(against('KeyReply', body), null)
  assert.deepEqual(body.item.sites, sites)
  assert.ok(!('id' in body.item))
})

const tokenSecret = 't'.repeat(40)
const signed = claims => request(signToken({ aud: apiAudience, ...claims }, tokenSecret, 300))
const admin = signed({ sub: '7', role: 'admin' })
const asked = { name: 'Agencia', scopes: ['content:read'], sites: null, test: false, rateLimit: 60, expiresInDays: 30 }

/** Un repositorio en memoria con lo que el controlador necesita. */
function panel() {
  const saved = []
  const mine = owner => saved.filter(key => !owner || key.owner?.id === owner)
  const keys = {
    async create(id, hash, key, by, owner) {
      saved.push({ id, hash, by, owner })
      return { id, ...key }
    },
    list: async owner => mine(owner),
    revoke: async (id, _by, owner) => mine(owner).some(key => key.id === id),
    revokeOf: async owner => mine(owner).length,
  }
  const read = []
  const uses = {
    list: async (days, of) => (read.push({ days, ...of }), []),
    signals: async of => (read.push(of), []),
  }
  return { saved, read, controller: new KeysController({ tokenSecret, sites }, keys, uses) }
}

test('el administrador crea, ve y anula claves, y el secreto se enseña una vez', async () => {
  const { saved, controller } = panel()
  const { secret, item } = await controller.create(admin, asked)
  assert.deepEqual(saved, [{ id: item.id, hash: hashOf(secret), by: '7', owner: undefined }])
  assert.equal(idOf(secret), item.id)
  assert.equal((await controller.list(admin)).items.length, 1)
  await controller.revoke(admin, item.id)
  await assert.rejects(controller.revoke(admin, 'otra'), fails('not_found', 404))
  for (const bad of [
    null,
    { ...asked, name: ' ' },
    { ...asked, scopes: [] },
    { ...asked, scopes: ['todo'] },
    { ...asked, sites: ['otro-sitio'] },
    { ...asked, rateLimit: 0 },
    { ...asked, expiresInDays: -1 },
    { ...asked, extra: 1 },
  ])
    await assert.rejects(controller.create(admin, bad), fails('invalid_request', 400))
  for (const other of [
    signed({ sub: '8', role: 'editor' }),
    signed({ sub: '8', role: 'editor', api: 'all' }),
    request(),
  ])
    for (const work of [controller.list(other), controller.create(other, asked), controller.used(other, {})])
      await assert.rejects(work, fails('forbidden', 403))
})

test('un programador gestiona solo sus claves, que siempre caducan y no abren leads reales', async () => {
  const { saved, read, controller } = panel()
  const ana = signed({ sub: '21', role: 'editor', api: 'own', name: 'Ana' })
  const { item: company } = await controller.create(admin, asked)
  const { item } = await controller.create(ana, { ...asked, scopes: ['content:read', 'leads:write'] })
  assert.deepEqual(saved[1].owner, { id: '21', name: 'Ana' })
  assert.deepEqual(
    (await controller.list(ana)).items.map(({ id }) => id),
    [item.id],
  )
  await assert.rejects(controller.revoke(ana, company.id), fails('not_found', 404))
  await controller.revoke(ana, item.id)
  await assert.rejects(controller.create(ana, { ...asked, expiresInDays: null }), fails('invalid_request', 400))
  await assert.rejects(controller.create(ana, { ...asked, scopes: ['leads:read'] }), fails('needs_admin', 403))
  await controller.create(ana, { ...asked, scopes: ['leads:read'], test: true })
  await controller.used(ana, { days: '30', keyId: company.id })
  assert.deepEqual(read, [{ days: 30, owner: '21', keyId: company.id }, { owner: '21' }], 'solo ve lo suyo')
  await controller.used(admin, {})
  assert.deepEqual(read[2], { days: 7, owner: undefined, keyId: undefined })
  for (const bad of [{ days: '0' }, { days: '91' }, { keyId: 'x' }, { otro: '1' }])
    await assert.rejects(controller.used(admin, bad), fails('invalid_request', 400))
  await assert.rejects(controller.revokeOf(ana, '21'), fails('forbidden', 403))
  await controller.revokeOf(admin, '21')
})

test('cada petición con clave deja constancia, también las rechazadas, sin guardar la dirección', async () => {
  const hasher = { hash: value => `huella de ${value.length}` }
  const { keys, keyed } = guardWith({ agencia: { scopes: ['content:read'] } })
  const guard = new KeyGuard({ sites }, keys, new Limits(), hasher)
  await guard.admit(keyed.agencia, reply(), 'content:read')
  assert.deepEqual(keyed.agencia.use, {
    keyId: idOf(keyed.agencia.headers.authorization.slice(7)),
    origin: 'huella de 9',
  })
  const gone = newKey(false)
  const unknown = request(gone.key)
  await assert.rejects(guard.admit(unknown, reply()))
  assert.equal(unknown.use.keyId, gone.id)

  const hooks = {}
  const done = []
  const server = { addHook: (name, hook) => (hooks[name] = hook) }
  installUsesGate(server, null)
  assert.deepEqual(hooks, {})
  installUsesGate(server, { record: async use => void done.push(use) })
  const call = { method: 'GET', routeOptions: { url: '/v1/tours' }, use: { keyId: 'k', origin: 'o' } }
  hooks.preSerialization(call, null, { items: [1, 2] }, () => {})
  await hooks.onResponse(call, { statusCode: 200 })
  await hooks.onResponse({ ...call, use: undefined }, { statusCode: 200 })
  assert.deepEqual(done, [{ keyId: 'k', origin: 'o', action: 'GET /v1/tours', status: 200, records: 2 }])
  installUsesGate(server, { record: async () => Promise.reject(new Error('sin base')) })
  await hooks.onResponse(call, { statusCode: 200 })
})
