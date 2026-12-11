import assert from 'node:assert/strict'
import test from 'node:test'
import { decisionSummary, formatDate } from '../src/admin/editorial/request.ts'

// HU-05 (RF-16, RF-17): el historial dice quién, cuándo, qué versión y en qué modo.
const occurred_at = '2026-12-11T15:04:05.000Z'
const event = { action: 'publish', publication_mode: 'direct', actor_id: 7, actor_email: 'editora@example.test', version_id: '42', occurred_at }

test('una publicación directa muestra la fecha legible, el modo, el correo y la versión', () => {
  assert.equal(decisionSummary(event), `${formatDate(occurred_at)}: Publicación directa · editora@example.test · versión 42`)
  assert.doesNotMatch(decisionSummary(event), /usuario #|T15:04:05/)
  assert.match(formatDate(occurred_at), /2026/)
})

test('si la cuenta ya no existe queda su identificador', () => {
  for (const actor_email of [null, undefined, '']) {
    assert.equal(decisionSummary({ ...event, actor_email }), `${formatDate(occurred_at)}: Publicación directa · usuario #7 · versión 42`)
  }
})

test('las demás decisiones conservan su acción, el modo revisado y el cambio de slug', () => {
  assert.equal(decisionSummary({ ...event, publication_mode: 'reviewed' }), `${formatDate(occurred_at)}: Publicación revisada · editora@example.test · versión 42`)
  assert.equal(decisionSummary({ ...event, action: 'submit', publication_mode: null }), `${formatDate(occurred_at)}: submit · editora@example.test · versión 42`)
  assert.equal(decisionSummary({ ...event, action: 'edit', publication_mode: null, previous_slug: null, next_slug: 'nuevo' }),
    `${formatDate(occurred_at)}: edit · editora@example.test · versión 42 · Slug: — → nuevo`)
  assert.equal(decisionSummary({ ...event, action: 'edit', publication_mode: null, previous_slug: 'viejo', next_slug: 'nuevo' }),
    `${formatDate(occurred_at)}: edit · editora@example.test · versión 42 · Slug: viejo → nuevo`)
})

test('una fecha ilegible no rompe la línea', () => {
  assert.equal(decisionSummary({ ...event, occurred_at: 'no es una fecha' }), '—: Publicación directa · editora@example.test · versión 42')
})
