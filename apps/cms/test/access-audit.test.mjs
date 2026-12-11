import assert from 'node:assert/strict'
import { test } from 'node:test'
import { auditEntityLabel, frontendBasePathChange, frontendUrlChange } from '../src/admin/users/auditLabels.ts'

test('HU-00: la auditoría nombra el cambio de la web del sitio y muestra la URL anterior y la nueva', () => {
  assert.equal(auditEntityLabel('sites'), 'web del sitio')
  // Las etiquetas existentes no cambian y una entidad desconocida se muestra tal cual.
  assert.deepEqual(['users', 'authorization_roles', 'site_memberships', 'global_grants', 'otra'].map(auditEntityLabel),
    ['cuenta', 'rol', 'membresía', 'concesión global', 'otra'])

  const event = (entity, previous, next) => ({ entity, previous_frontend_url: previous, frontend_url: next })
  assert.deepEqual(frontendUrlChange(event('sites', null, 'http://localhost:3000')), { previous: 'Sin URL', next: 'http://localhost:3000' })
  assert.deepEqual(frontendUrlChange(event('sites', 'http://localhost:3000', 'https://www.illapa.example')),
    { previous: 'http://localhost:3000', next: 'https://www.illapa.example' })
  assert.deepEqual(frontendUrlChange(event('sites', 'https://www.illapa.example', null)), { previous: 'https://www.illapa.example', next: 'Sin URL' })
  // Los demás eventos no muestran columnas de URL.
  for (const entity of ['users', 'authorization_roles', 'site_memberships', 'global_grants']) {
    assert.equal(frontendUrlChange(event(entity, null, null)), null)
    assert.equal(frontendUrlChange(event(entity, 'http://localhost:3000', 'x')), null)
  }
})

test('HU-01: la auditoría muestra la ruta base anterior y la nueva del cambio de la web del sitio', () => {
  const event = (entity, previous, next) => ({ entity, previous_frontend_base_path: previous, frontend_base_path: next })
  assert.deepEqual(frontendBasePathChange(event('sites', null, '/es/')), { previous: 'Sin ruta base', next: '/es/' })
  assert.deepEqual(frontendBasePathChange(event('sites', '/es/', '/')), { previous: '/es/', next: '/' })
  assert.deepEqual(frontendBasePathChange(event('sites', '/', null)), { previous: '/', next: 'Sin ruta base' })
  // Un evento anterior a HU-01 no llevaba ruta base: no se muestra una fila vacía.
  assert.equal(frontendBasePathChange(event('sites', null, null)), null)
  assert.equal(frontendBasePathChange(event('sites', undefined, undefined)), null)
  for (const entity of ['users', 'authorization_roles', 'site_memberships', 'global_grants']) {
    assert.equal(frontendBasePathChange(event(entity, '/', '/es/')), null)
  }
})
