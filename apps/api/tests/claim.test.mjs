import assert from 'node:assert/strict'
import test from 'node:test'
import { validateAnswer, validateClaim } from '../dist/modules/claim/claim.contract.js'
import { claimMessage, claimSheet } from '../dist/modules/claim/claim.mail.js'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'

const claim = {
  siteId: 'fixture',
  language: 'en',
  firstName: 'Ada',
  lastName: 'Example',
  documentType: 'passport',
  documentNumber: 'X1234567',
  email: 'ada@example.invalid',
  phone: '+51 900 000 000',
  address: '1 Example Street',
  kind: 'complaint',
  goodType: 'service',
  service: 'Sample tour',
  detail: 'What happened',
  request: 'What I ask for',
  accepted: true,
  website: '',
}

test('el contrato de la reclamación exige todos los campos legales y la aceptación', () => {
  assert.equal(validateClaim(claim), true)
  assert.equal(validateClaim({ ...claim, guardian: 'Parent', amount: 'USD 100', tripDate: '2026-05-01' }), true)
  for (const invalid of [
    { ...claim, accepted: false },
    { ...claim, documentNumber: '12' },
    { ...claim, kind: 'other' },
    { ...claim, language: 'fr' },
    { ...claim, tripDate: '01/05/2026' },
    { ...claim, detail: ' ' },
    { ...claim, request: undefined },
    { ...claim, extra: true },
  ])
    assert.equal(validateClaim(invalid), false)
  assert.equal(validateAnswer({ text: 'Answer' }), true)
  assert.equal(validateAnswer({ text: '' }), false)
})

test('la hoja lleva número, proveedor, consumidor, reclamación y la respuesta cuando existe', () => {
  const record = { id: 'x', number: '2026-000007', createdAt: '2026-03-01T15:00:00.000Z', claim, mail: 'pending' }
  const sheet = claimSheet(record, 'Example S.A.C. · RUC 00000000000')
  for (const part of [
    '2026-000007',
    'RUC 00000000000',
    'Ada Example',
    'PASSPORT X1234567',
    'Complaint · Service: Sample tour',
  ])
    assert.ok(sheet.includes(part), part)
  assert.equal(sheet.includes('Response from the provider'), false)
  const copy = claimMessage({ record, what: 'copy' })
  assert.equal(copy.subject, 'Claim sheet N.º 2026-000007')
  assert.match(copy.text, /fifteen \(15\) business days/)
  assert.match(copy.text, /INDECOPI/)
  const answered = { ...record, response: 'We refunded it', respondedAt: '2026-03-05T15:00:00.000Z' }
  const answer = claimMessage({ record: answered, what: 'answer' })
  assert.equal(answer.subject, 'Response from the provider N.º 2026-000007')
  assert.ok(answer.text.includes('We refunded it'))
  assert.ok(claimSheet({ ...record, claim: { ...claim, language: 'es' } }).includes('LIBRO DE RECLAMACIONES'))
})

test('con la captura desactivada el libro responde 503 y nunca 500', async () => {
  const app = await createApp(readConfig({}))
  try {
    for (const request of [
      { method: 'POST', url: '/v1/claims', payload: claim },
      { method: 'GET', url: '/v1/claims' },
      { method: 'PUT', url: '/v1/claims/x/response', payload: { text: 'a' } },
    ]) {
      const result = await app.inject(request)
      assert.ok([403, 503].includes(result.statusCode), `${request.method} ${result.statusCode}`)
    }
  } finally {
    await app.close()
  }
})
