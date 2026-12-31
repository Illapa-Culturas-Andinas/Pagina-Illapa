import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'
import { validateInquiry } from '../dist/modules/inquiry/inquiry.contract.js'
import { inquiryMail } from '../dist/modules/inquiry/inquiry.mail.js'
import { LeadsController } from '../dist/modules/leads/leads.controller.js'
import { LeadsService } from '../dist/modules/leads/leads.service.js'
import { against, fails, guardWith, reply, sites } from './integrations.mjs'

const crmKey = 'c'.repeat(40)
const id = n => `00000000-0000-4000-8000-00000000000${n}`
const source = { path: '/tours/cusco/', title: 'Cusco 7 días', tour: true }
const row = n => ({
  cursor: `${n}_${id(n)}`,
  lead: {
    id: id(n),
    siteId: 'site-es',
    name: 'Ana',
    email: 'ana@example.test',
    message: 'Hola',
    source: n === 1 ? source : null,
    partner: null,
    createdAt: '2026-12-28T00:00:00.000Z',
  },
})
const scopes = ['leads:read', 'leads:write']

function setup() {
  const asked = []
  const captured = []
  const { guard, keyed } = guardWith({
    crm: { scopes: ['leads:read'] },
    agencia: { scopes, sites: ['site-es'] },
    prueba: { scopes, test: true },
  })
  const service = new LeadsService(
    {
      async after(range) {
        asked.push(range)
        const from = Number(range.after?.split('_')[0] ?? 0)
        return [row(1), row(2), row(3)].slice(from, from + range.limit)
      },
    },
    {
      async capture(...given) {
        captured.push(given)
        return { id: id(9) }
      },
    },
  )
  return { asked, captured, keyed, api: new LeadsController(guard, service) }
}
const list = (api, from, query) => api.list(from, reply(), query)

test('sin una clave válida no hay leads; la del CRM en la configuración sigue sirviendo', async () => {
  assert.equal(readConfig({ CRM_API_KEY: 'corta' }).crmKey, undefined)
  const app = await createApp(readConfig({ CRM_API_KEY: crmKey }))
  const read = authorization => app.inject({ url: '/v1/leads', headers: authorization ? { authorization } : {} })
  try {
    for (const bad of [undefined, 'Bearer', crmKey, `Bearer ${crmKey}x`]) {
      const closed = await read(bad)
      assert.deepEqual([closed.statusCode, closed.json()], [401, { code: 'invalid_key' }])
    }
    assert.deepEqual((await read(`Bearer ${crmKey}`)).json(), { code: 'capture_disabled' })
  } finally {
    await app.close()
  }
})

test('el CRM recorre los leads por tandas y guarda desde dónde seguir', async () => {
  const { api, asked, keyed } = setup()
  const first = await list(api, keyed.crm, { limit: '2' })
  assert.deepEqual([first.items.length, first.more, first.next], [2, true, row(2).cursor])
  assert.deepEqual(first.items[0].source, source)
  assert.equal(against('LeadsPage', first), null)
  const second = await list(api, keyed.crm, { after: first.next, siteId: 'site-es' })
  assert.deepEqual([second.items.length, second.more, second.next], [1, false, row(3).cursor])
  assert.deepEqual(asked, [
    { after: undefined, sites: null, limit: 3 },
    { after: first.next, sites: ['site-es'], limit: 51 },
  ])
  const none = await list(api, keyed.crm, { after: second.next })
  assert.deepEqual([none.items, none.more, none.next], [[], false, second.next])
  for (const bad of [{ after: 'x' }, { limit: '0' }, { limit: '201' }, { siteId: '../etc' }, { otro: '1' }])
    await assert.rejects(list(api, keyed.crm, bad), fails('invalid_request', 400))
  await list(api, keyed.agencia, {})
  assert.deepEqual(asked.at(-1).sites, ['site-es'], 'una clave de un mercado no ve los demás')
  await assert.rejects(list(api, keyed.agencia, { siteId: 'site-en' }), fails('site_denied', 403))
})

test('una agencia envía sus leads, con su nombre y su propia clave de idempotencia', async () => {
  const { api, captured, keyed } = setup()
  const lead = { siteId: 'site-es', name: 'Ana', email: 'ana@example.test', message: 'Hola', source }
  const key = randomUUID()
  const send = (from, body, headers = { 'idempotency-key': key }) =>
    api.create({ ...from, headers: { ...from.headers, ...headers } }, reply(), body)
  const receipt = await send(keyed.agencia, lead)
  assert.equal(against('LeadReceipt', receipt), null)
  assert.deepEqual([receipt.id, receipt.test], [id(9), false])
  const [body, idempotency, partner] = captured[0]
  assert.deepEqual([body, partner], [{ ...lead, website: '' }, 'agencia'])
  assert.match(idempotency, new RegExp(`^[0-9a-f]{12}:${key}$`))
  await assert.rejects(send(keyed.crm, lead), fails('insufficient_scope', 403))
  await assert.rejects(send(keyed.agencia, { ...lead, siteId: 'site-en' }), fails('site_denied', 403))
  await assert.rejects(send(keyed.agencia, lead, {}), error => error.getStatus() === 400)
  for (const bad of [{ ...lead, email: 'x' }, { ...lead, partner: 'otra' }, { ...lead, source: { path: 'x' } }, null])
    await assert.rejects(send(keyed.agencia, bad), fails('invalid_request', 400))
  assert.equal((await send(keyed.prueba, lead)).test, true)
  assert.equal(captured.length, 1, 'una clave de prueba no guarda nada')
})

test('una clave de prueba lee leads inventados, con el mismo cursor', async () => {
  const { api, asked, keyed } = setup()
  const first = await list(api, keyed.prueba, { limit: '1' })
  assert.equal(against('LeadsPage', first), null)
  assert.deepEqual([first.items.length, first.more, first.items[0].siteId], [1, true, sites[0]])
  const second = await list(api, keyed.prueba, { after: first.next })
  assert.deepEqual([second.items.length, second.more], [1, false])
  assert.deepEqual((await list(api, keyed.prueba, { after: second.next })).items, [])
  assert.equal(asked.length, 0)
})

test('la consulta puede decir de qué tour viene, y ventas lo lee en el correo', () => {
  const inquiry = { siteId: 'illapa-es', name: 'Ana', email: 'ana@example.test', message: 'Hola', website: '', source }
  assert.equal(validateInquiry(inquiry), true)
  for (const bad of [
    { ...source, path: 'https://otro.example' },
    { ...source, title: '' },
    { ...source, tour: 'sí' },
    { ...source, extra: 1 },
  ])
    assert.equal(validateInquiry({ ...inquiry, source: bad }), false)
  assert.match(inquiryMail(inquiry, 'x').text, /Tour: Cusco 7 días \(\/tours\/cusco\/\)\n/)
  const forged = inquiryMail({ ...inquiry, source: { ...source, title: 'A\nCorreo: b', tour: false } }, 'x')
  assert.match(forged.text, /Página: A Correo: b/)
  assert.doesNotMatch(inquiryMail({ ...inquiry, source: undefined }, 'x').text, /Tour|Página/)
})
