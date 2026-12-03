import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assertPerfURL, assertPerfIdentity } from './guard.mjs'

test('perf refuses other hosts, databases, ports and persistent identities', () => {
  const url = 'postgres://perf:synthetic@127.0.0.1:55432/illapa_perf_test'
  assertPerfURL(url)
  for (const bad of [url.replace('127.0.0.1', 'example.test'), url.replace('55432', '55431'), url.replace('illapa_perf_test', 'illapa_cms')]) assert.throws(() => assertPerfURL(bad))
  const now = Date.now()
  const identity = { name: 'illapa_perf_test', oid: 1234, marker: JSON.stringify({ purpose: 'illapa-disposable', databaseOid: 1234, expiresAt: now / 1000 + 3600 }) }
  assertPerfIdentity(identity, now)
  for (const bad of [{ ...identity, name: 'persistent' }, { ...identity, oid: 4321 }, { ...identity, marker: null }, { ...identity, marker: JSON.stringify({ purpose: 'illapa-disposable', databaseOid: 1234, expiresAt: now / 1000 - 1 }) }]) assert.throws(() => assertPerfIdentity(bad, now))
})
