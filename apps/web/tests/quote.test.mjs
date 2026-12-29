import assert from 'node:assert/strict'
import { test } from 'node:test'
import { messagesFor } from '../src/lib/messages/index.ts'
import { quoteLines, quoteMessage, validEmail, validPhone } from '../src/lib/quote.ts'

const text = messagesFor('es')
const quote = { subject: 'Cusco 7 días', isTour: true, adults: 2, children: 1 }

test('la solicitud lleva el tour, la fecha, los viajeros y el teléfono, y después el mensaje', () => {
  const lines = quoteLines({ ...quote, date: '2027-05-10', phone: '+34 600 000 000' }, text, 'es')
  assert.equal(
    quoteMessage(lines, 'Somos vegetarianos.'),
    'Tour: Cusco 7 días\nFecha del viaje: 10 de mayo de 2027\nViajeros: 2 adultos, 1 niño\nWhatsApp: +34 600 000 000\n\nSomos vegetarianos.',
  )
})

test('una campaña lleva su salida fija, y quien no sabe la fecha lo dice', () => {
  const fixed = quoteLines({ ...quote, departure: 'Del 8 al 17 de julio de 2027' }, text, 'es')
  assert.deepEqual(fixed[1], { label: text.departure, value: 'Del 8 al 17 de julio de 2027' })
  assert.equal(quoteLines(quote, text, 'es')[1].value, text.quoteNoDate)
})

test('fuera de un tour se indica la página y el tipo de viaje', () => {
  const lines = quoteLines({ ...quote, isTour: false, tripType: 'Trekking' }, text, 'es')
  assert.deepEqual(
    lines.slice(0, 2).map(line => line.label),
    [text.quotePage, text.quoteType],
  )
})

test('el correo y el teléfono se comprueban; el teléfono, con código de país', () => {
  assert.equal(validEmail('ana@correo.com'), true)
  assert.equal(validEmail('ana@correo'), false)
  for (const phone of ['+34 600 000 000', '0051 944 714 563', '+1 (555) 010-0000'])
    assert.equal(validPhone(phone), true)
  for (const phone of ['600 000 000', '+34', 'hola', '+34 600 abc 000']) assert.equal(validPhone(phone), false)
})
