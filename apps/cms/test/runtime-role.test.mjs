import assert from 'node:assert/strict'
import test from 'node:test'
import { assertRuntimeDatabaseRole } from '../src/operations/runtimeDatabaseRole.ts'

test('server startup refuses owner/superuser while accepting the restricted runtime role', async () => {
  const payload = privileged => ({ db: { pool: { query: async () => ({ rows: [{ privileged }] }) } } })
  await assert.rejects(assertRuntimeDatabaseRole(payload(true)), /restricted non-owner/)
  await assertRuntimeDatabaseRole(payload(false))
})
