import assert from 'node:assert/strict'
import test from 'node:test'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'
import { validateInquiry } from '../dist/modules/inquiry/inquiry.contract.js'
import { inquiryMail } from '../dist/modules/inquiry/inquiry.mail.js'
import { openapi } from '../dist/modules/leads/leads.contract.js'
import { LeadsController } from '../dist/modules/leads/leads.controller.js'
import { LeadsService } from '../dist/modules/leads/leads.service.js'

const crmKey = 'c'.repeat(40)
const id = n => `00000000-0000-4000-8000-00000000000${n}`
const source = { path: '/tours/cusco/', title: 'Cusco 7 días', tour: true }
const row = n => ({
  cursor: `${n}_${id(n)}`,
  lead: {
    id: id(n),
    siteId: 'illapa-es',
    name: 'Ana',
    email: 'ana@example.test',
    message: 'Hola',
    source: n === 1 ? source : null,
    createdAt: '2026-12-28T00:00:00.000Z',
  },
})
const request = (key = crmKey) => ({ headers: { authorization: `Bearer ${key}` } })
const fails = (code, status) => error => error.code === code && error.getStatus() === status

test('sin clave configurada los leads están apagados; con otra clave, cerrados', async () => {
  assert.equal(readConfig({ CRM_API_KEY: 'corta' }).crmKey, undefined)
  const off = await createApp(readConfig({}))
  const on = await createApp(readConfig({ CRM_API_KEY: crmKey }))
  const read = (app, authorization) => app.inject({ url: '/v1/leads', headers: authorization ? { authorization } : {} })
  try {
    const closed = await read(off, `Bearer ${crmKey}`)
    assert.deepEqual([closed.statusCode, closed.json()], [503, { code: 'leads_off' }])
    for (const bad of [undefined, 'Bearer', crmKey, `Bearer ${crmKey}x`])
      assert.equal((await read(on, bad)).statusCode, 403)
    assert.deepEqual((await read(on, `Bearer ${crmKey}`)).json(), { code: 'capture_disabled' })
  } finally {
    await off.close()
    await on.close()
  }
})

test('el CRM recorre los leads por tandas y guarda desde dónde seguir', async () => {
  const asked = []
  const controller = new LeadsController(
    { crmKey },
    new LeadsService({
      async after(query) {
        asked.push(query)
        const from = Number(query.after?.split('_')[0] ?? 0)
        return [row(1), row(2), row(3)].slice(from, from + query.limit)
      },
    }),
  )
  const first = await controller.list(request(), { limit: '2' })
  assert.deepEqual([first.items.length, first.more, first.next], [2, true, row(2).cursor])
  assert.deepEqual(first.items[0].source, source)
  const ajv = new Ajv2020({ strict: false, formats: { uuid: true, 'date-time': true } })
  assert.ok(ajv.compile({ ...openapi, $ref: '#/components/schemas/LeadsPage' })(first))
  const second = await controller.list(request(), { after: first.next, siteId: 'illapa-es' })
  assert.deepEqual([second.items.length, second.more, second.next], [1, false, row(3).cursor])
  assert.deepEqual(asked[1], { after: first.next, siteId: 'illapa-es', limit: 51 })
  const none = await controller.list(request(), { after: second.next })
  assert.deepEqual([none.items, none.more, none.next], [[], false, second.next])
  for (const bad of [{ after: 'x' }, { limit: '0' }, { limit: '201' }, { siteId: '../etc' }, { otro: '1' }])
    await assert.rejects(controller.list(request(), bad), fails('invalid_request', 400))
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
