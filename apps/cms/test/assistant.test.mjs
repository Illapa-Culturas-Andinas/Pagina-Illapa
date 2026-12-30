// Asistente de contenidos: sesión que se reenvía al agente y esquema que se le describe.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { componentBlocks } from '../src/catalog/index.ts'
import { describeFields, describePages } from '../src/assistant/schema.ts'
import {
  assistantStrategy,
  assistantStrategyName,
  delegationAllows,
  delegationToken,
} from '../src/assistant/delegation.ts'

test('el permiso del asistente solo abre sus rutas, y solo guarda borradores', () => {
  const allowed = [
    ['GET', '/users/me', false],
    ['GET', '/pages', true],
    ['GET', '/pages', false],
    ['GET', '/pages/12', true],
    ['GET', '/assistant/schema', false],
    ['GET', '/assistant/options', false],
    ['POST', '/pages', true],
    ['PATCH', '/pages/12', true],
  ]
  for (const [method, path, draft] of allowed)
    assert.equal(delegationAllows(method, path, draft), true, `${method} ${path}`)
  const refused = [
    ['PATCH', '/pages/12', false], // sin ?draft=true publicaría
    ['PATCH', '/pages', true], // edición en bloque
    ['DELETE', '/pages/12', true],
    ['POST', '/pages', false],
    ['POST', '/pages/12', true],
    ['POST', '/pages/12/duplicate', true],
    ['POST', '/pages/12/copy', false], // cada mercado escribe su página: el asistente no copia
    ['POST', '/pages/copy', true],
    ['GET', '/pages/12/versions', true],
    ['GET', '/pages/versions', true],
    ['GET', '/users', false],
    ['GET', '/users/1', false],
    ['PATCH', '/users/1', true],
    ['GET', '/platform/token', false],
    ['GET', '/media', false],
    ['GET', '/sites', false],
    ['POST', '/users/logout', false],
    ['POST', '/graphql', false],
    ['GET', '/pages/12/', true],
    ['GET', '/pages/abc', true],
    ['get', '/pages', true],
  ]
  for (const [method, path, draft] of refused)
    assert.equal(delegationAllows(method, path, draft), false, `${method} ${path}`)
})

test('el permiso del asistente se emite para una sesión y no sirve como token de otra cosa', async () => {
  const { signToken, verifyToken, apiAudience } = await import('@platform/kernel/token')
  const secret = 'p'.repeat(32)
  const payload = { secret, config: { routes: { api: '/api' } } }
  const token = delegationToken({ user: { id: 7, _sid: 'sesion-1' }, payload })
  assert.deepEqual((({ aud, sub, sid }) => ({ aud, sub, sid }))(verifyToken(token, secret, 'cms-assistant')), {
    aud: 'cms-assistant',
    sub: '7',
    sid: 'sesion-1',
  })
  assert.equal(verifyToken(token, secret, apiAudience), null, 'no vale para la API')
  assert.ok(verifyToken(token, secret, 'cms-assistant').exp - Date.now() / 1000 <= 600, 'diez minutos como mucho')
  assert.equal(delegationToken({ user: { id: 7 }, payload }), null, 'sin sesión no hay permiso')
  assert.equal(delegationToken({ user: null, payload }), null)
  // Quien ya actúa con un permiso no puede pedir otro: no se renueva solo.
  assert.equal(delegationToken({ user: { id: 7, _sid: 'sesion-1', _strategy: assistantStrategyName }, payload }), null)

  const users = {
    7: {
      id: 7,
      role: 'editor',
      sessions: [
        { id: 'sesion-1', expiresAt: new Date(Date.now() + 60_000).toISOString() },
        { id: 'vencida', expiresAt: new Date(Date.now() - 1000).toISOString() },
      ],
    },
  }
  const who = async (value, method = 'GET', url = 'http://cms/api/pages?draft=true') => {
    const { pathname, searchParams } = new URL(url)
    const lookups = []
    const result = await assistantStrategy.authenticate({
      headers: new Headers(value ? { Authorization: `JWT ${value}` } : {}),
      payload: { ...payload, findByID: async ({ id }) => (lookups.push(id), users[id] ?? null) },
      req: { method, pathname, searchParams },
    })
    return { user: result.user, lookups: lookups.length }
  }
  const granted = await who(token)
  assert.equal(granted.user.id, 7)
  assert.equal(granted.user.collection, 'users')
  assert.equal(granted.user._strategy, assistantStrategyName)
  assert.equal((await who(token, 'PATCH', 'http://cms/api/pages/3?draft=true')).user.id, 7)

  // Fuera de sus rutas no identifica a nadie, y ni siquiera consulta la cuenta.
  for (const [method, url] of [
    ['DELETE', 'http://cms/api/pages/3'],
    ['GET', 'http://cms/api/users'],
    ['PATCH', 'http://cms/api/pages/3'],
    ['GET', 'http://cms/admin'],
    ['GET', 'http://cms/apipages'],
  ])
    assert.deepEqual(await who(token, method, url), { user: null, lookups: 0 }, `${method} ${url}`)
  const sign = (claims, key = secret, ttl = 600, now) =>
    signToken({ aud: 'cms-assistant', sub: '7', sid: 'sesion-1', ...claims }, key, ttl, now)
  assert.equal((await who(sign({}))).user.id, 7)
  assert.equal((await who(sign({}, 'x'.repeat(32)))).user, null, 'otro secreto')
  assert.equal((await who(sign({ aud: 'platform-api' }))).user, null, 'emitido para otro servicio')
  assert.equal((await who(sign({}, secret, 600, Date.now() - 900_000))).user, null, 'caducado')
  assert.equal((await who(sign({ sid: 'cerrada' }))).user, null, 'la sesión ya no existe')
  assert.equal((await who(sign({ sid: 'vencida' }))).user, null, 'la sesión venció')
  assert.equal((await who(sign({ sub: '8' }))).user, null, 'la cuenta no existe')
  assert.equal((await who(sign({ sub: '7 OR 1=1' }))).lookups, 0)
  assert.equal((await who(null)).user, null)
  assert.equal((await who('no-es-un-token')).user, null)
})

test('describeFields aplana la maquetación y describe textos, listas y grupos', () => {
  const label = { es: 'Título', en: 'Title', pt: 'Título' }
  const fields = describeFields([
    { type: 'ui', name: 'boton', admin: { components: {} } },
    {
      type: 'row',
      fields: [
        { type: 'text', name: 'title', label, required: true, maxLength: 70 },
        { type: 'text', name: 'tags', hasMany: true },
      ],
    },
    {
      type: 'tabs',
      tabs: [
        { label: 'Contenido', fields: [{ type: 'richText', name: 'body' }] },
        {
          name: 'seo',
          label: { es: 'SEO', en: 'SEO', pt: 'SEO' },
          fields: [{ type: 'textarea', name: 'description' }],
        },
      ],
    },
    { type: 'array', name: 'items', maxRows: 30, fields: [{ type: 'text', name: 'question', required: true }] },
    { type: 'upload', name: 'image', relationTo: 'media', required: true },
  ])
  assert.deepEqual(fields, [
    { name: 'title', type: 'text', label, required: true, maxLength: 70 },
    { name: 'tags', type: 'other' },
    { name: 'body', type: 'richText', label: undefined },
    {
      name: 'seo',
      type: 'group',
      label: { es: 'SEO', en: 'SEO', pt: 'SEO' },
      fields: [{ name: 'description', type: 'textarea', label: undefined }],
    },
    {
      name: 'items',
      type: 'array',
      label: undefined,
      maxRows: 30,
      fields: [{ name: 'question', type: 'text', label: undefined, required: true }],
    },
    { name: 'image', type: 'other', required: true },
  ])
})

test('describePages incluye todos los componentes del catálogo', () => {
  const schema = describePages([{ type: 'text', name: 'title' }], componentBlocks)
  assert.deepEqual(Object.keys(schema.components).sort(), componentBlocks.map(b => b.slug).sort())
  const faq = schema.components.faq
  assert.equal(faq.label?.es, 'Preguntas frecuentes')
  const items = faq.fields.find(f => f.name === 'items')
  assert.equal(items?.type, 'array')
  assert.deepEqual(
    items.fields.filter(f => f.type !== 'other').map(f => [f.name, f.required ?? false]),
    [
      ['question', true],
      ['answer', true],
    ],
  )
})
