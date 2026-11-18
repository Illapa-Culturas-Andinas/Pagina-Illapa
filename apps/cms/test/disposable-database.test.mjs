import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { assertDisposableDown, matchesDisposableIdentity } from '../src/operations/disposableDatabase.ts'

const originalEnvironment = { NODE_ENV: process.env.NODE_ENV, ILLAPA_ALLOW_DESTRUCTIVE_DOWN: process.env.ILLAPA_ALLOW_DESTRUCTIVE_DOWN, ILLAPA_DISPOSABLE_DATABASE: process.env.ILLAPA_DISPOSABLE_DATABASE }
after(() => { for (const [key, value] of Object.entries(originalEnvironment)) { if (value === undefined) delete process.env[key]; else process.env[key] = value } })
const name = 'illapa_disposable_' + 'a'.repeat(32)
const now = Date.now()
const identity = { name, oid: 12345, marker: JSON.stringify({ purpose: 'illapa-disposable', databaseOid: 12345, expiresAt: Math.floor(now / 1000) + 3600 }) }

test('disposable identity binds actual database name, OID and a short-lived out-of-band marker', () => {
  assert.equal(matchesDisposableIdentity(identity, name, now), true)
  for (const changed of [
    { ...identity, name: 'illapa_cms' }, { ...identity, oid: 54321 },
    { ...identity, marker: null }, { ...identity, marker: 'invalid' },
    { ...identity, marker: JSON.stringify({ purpose: 'illapa-disposable', databaseOid: identity.oid, expiresAt: now / 1000 - 1 }) },
    { ...identity, marker: JSON.stringify({ purpose: 'illapa-disposable', databaseOid: identity.oid, expiresAt: now / 1000 + 172800 }) },
  ]) assert.equal(matchesDisposableIdentity(changed, changed.name, now), false)
  assert.equal(matchesDisposableIdentity(identity, 'other', now), false)
})

test('a flag alone, a production environment or a different database never permits down', async () => {
  process.env.NODE_ENV = 'test'
  process.env.ILLAPA_ALLOW_DESTRUCTIVE_DOWN = 'disposable-only'
  delete process.env.ILLAPA_DISPOSABLE_DATABASE
  const db = { execute: async () => ({ rows: [identity] }) }
  await assert.rejects(() => assertDisposableDown(db), /identity/)
  process.env.ILLAPA_DISPOSABLE_DATABASE = name
  await assertDisposableDown(db)
  process.env.NODE_ENV = 'production'
  await assert.rejects(() => assertDisposableDown(db), /production/)
  process.env.NODE_ENV = 'test'
  await assert.rejects(() => assertDisposableDown({ execute: async () => ({ rows: [{ ...identity, name: 'illapa_cms' }] }) }), /identity/)
  delete process.env.ILLAPA_ALLOW_DESTRUCTIVE_DOWN
  await assert.rejects(() => assertDisposableDown(db), /opt-in/)
})
