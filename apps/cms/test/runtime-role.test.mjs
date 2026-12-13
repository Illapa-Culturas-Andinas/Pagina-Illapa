import assert from 'node:assert/strict'
import test from 'node:test'
import { assertRuntimeDatabaseRole, enforceRuntimeDatabaseRole } from '../src/operations/runtimeDatabaseRole.ts'

test('server startup refuses owner/superuser while accepting the restricted runtime role', async () => {
  const payload = privileged => ({ db: { pool: { query: async () => ({ rows: [{ privileged }] }) } } })
  await assert.rejects(assertRuntimeDatabaseRole(payload(true)), /restricted non-owner/)
  await assertRuntimeDatabaseRole(payload(false))
})

test('a failed connection keeps denying subsequent initialization attempts and closes each pool', async () => {
  let connected = 0, closed = 0
  const payload = { db: { pool: { query: async () => ({ rows: [{ privileged: true }] }) } } }
  const factory = enforceRuntimeDatabaseRole({ init: () => ({ connect: async () => { connected++ }, destroy: async () => { closed++ } }) })
  for (let attempt = 0; attempt < 3; attempt++) {
    const adapter = factory.init({ payload })
    await assert.rejects(adapter.connect(), /restricted non-owner/)
  }
  assert.equal(connected, 3)
  assert.equal(closed, 3)
})
