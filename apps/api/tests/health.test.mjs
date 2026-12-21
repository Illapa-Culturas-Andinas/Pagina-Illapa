import assert from 'node:assert/strict'
import test from 'node:test'
import { HealthController } from '../dist/modules/health/health.controller.js'

test('la comprobación de salud nombra el servicio correcto sin depender de nada externo', () => {
  assert.deepEqual(new HealthController({}, {}).check(), { status: 'ok', service: 'api' })
})
