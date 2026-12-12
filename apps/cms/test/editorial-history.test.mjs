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

test('HU-07: el historial distingue una restauración y lista las publicaciones restaurables', async () => {
  const { decisionSummary, publishedVersions, restoreBlocked } = await import('../src/admin/editorial/request.ts')
  const at = '2026-12-10T15:00:00.000Z'
  const history = [
    { action: 'edit', version_id: '9', actor_id: 4, actor_email: 'editora@example.test', occurred_at: at, restored_from: '3' },
    { action: 'publish', publication_mode: 'direct', version_id: '7', actor_id: 4, actor_email: 'editora@example.test', occurred_at: at },
    { action: 'approve', version_id: '3', actor_id: 5, occurred_at: at },
    { action: 'publish', publication_mode: 'reviewed', version_id: '3', actor_id: 6, actor_email: null, occurred_at: at },
    { action: 'edit', version_id: '3', actor_id: 4, occurred_at: at, restored_from: null },
  ]
  assert.match(decisionSummary(history[0]), /Restauración de la versión 3 · editora@example\.test · versión 9$/)
  assert.match(decisionSummary(history[4]), /: edit · usuario #4 · versión 3$/)
  const versions = publishedVersions(history, '7')
  assert.deepEqual(versions.map(item => [item.version, item.current]), [['7', true], ['3', false]])
  assert.match(versions[0].label, /^Versión 7 · .* · publicación directa · editora@example\.test$/)
  assert.match(versions[1].label, /publicación revisada · usuario #6$/)
  assert.deepEqual(publishedVersions(undefined, null), [])
  // Motivos por los que no se puede restaurar ahora, por orden de prioridad.
  const ok = { allowed: true, state: 'draft', dirty: false, archived: false }
  assert.equal(restoreBlocked(ok), null)
  assert.equal(restoreBlocked({ ...ok, state: 'published' }), null)
  assert.equal(restoreBlocked({ ...ok, state: 'rejected' }), null)
  assert.match(restoreBlocked({ ...ok, allowed: false, dirty: true }), /no tiene permiso/)
  assert.match(restoreBlocked({ ...ok, archived: true }), /archivado/)
  assert.match(restoreBlocked({ ...ok, state: 'in-review' }), /revisión en curso/)
  assert.match(restoreBlocked({ ...ok, state: 'approved' }), /revisión en curso/)
  assert.match(restoreBlocked({ ...ok, dirty: true }), /cambios sin guardar/)
})
