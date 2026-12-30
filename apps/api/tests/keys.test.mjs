import assert from 'node:assert/strict'
import test from 'node:test'
import { apiAudience, signToken } from '@platform/kernel/token'
import { Limits } from '../dist/core/limits.js'
import { KeysController, OwnKeyController } from '../dist/modules/keys/keys.controller.js'
import { KeyGuard } from '../dist/modules/keys/keys.guard.js'
import { hashOf, idOf, newKey } from '../dist/modules/keys/keys.secret.js'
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

test('solo un administrador crea, ve y anula claves, y el secreto se enseña una vez', async () => {
  const tokenSecret = 't'.repeat(40)
  const as = role => request(signToken({ aud: apiAudience, sub: '7', role }, tokenSecret, 300))
  const saved = []
  const keys = {
    async create(id, hash, key, by) {
      saved.push({ id, hash, by })
      return { id, ...key }
    },
    list: async () => saved,
    revoke: async id => id === saved[0].id,
  }
  const controller = new KeysController({ tokenSecret, sites }, keys)
  const asked = {
    name: 'Agencia',
    scopes: ['content:read'],
    sites: null,
    test: false,
    rateLimit: 60,
    expiresInDays: 30,
  }
  const { secret, item } = await controller.create(as('admin'), asked)
  assert.deepEqual(saved, [{ id: item.id, hash: hashOf(secret), by: '7' }])
  assert.equal(idOf(secret), item.id)
  assert.equal((await controller.list(as('admin'))).items.length, 1)
  await controller.revoke(as('admin'), item.id)
  await assert.rejects(controller.revoke(as('admin'), 'otra'), fails('not_found', 404))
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
    await assert.rejects(controller.create(as('admin'), bad), fails('invalid_request', 400))
  for (const role of ['editor', undefined])
    await assert.rejects(controller.create(as(role), asked), error => error.getStatus() === 403)
  await assert.rejects(controller.list(request()), error => error.getStatus() === 403)
})
