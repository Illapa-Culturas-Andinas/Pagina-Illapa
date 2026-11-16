import assert from 'node:assert/strict'
import test from 'node:test'
import { HealthController } from '../dist/modules/health/health.controller.js'

test('health controller reports the correct service without external dependencies', () => {
  assert.deepEqual(new HealthController().check(), { status: 'ok', service: 'illapa-api' })
})
