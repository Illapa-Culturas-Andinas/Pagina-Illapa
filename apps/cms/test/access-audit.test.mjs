import assert from 'node:assert/strict'
import { test } from 'node:test'
import { auditEntityLabel, frontendUrlChange } from '../src/admin/users/auditLabels.ts'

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
