import assert from 'node:assert/strict'

export function assertPerfURL(value) {
  const url = new URL(value)
  assert.ok(url.protocol === 'postgres:' && url.hostname === '127.0.0.1' && url.port === '55432' && url.pathname === '/illapa_perf_test', 'Only dedicated local perf database allowed')
}

export function assertPerfIdentity(identity, now = Date.now()) {
  const marker = JSON.parse(identity?.marker || 'null')
  assert.ok(identity?.name === 'illapa_perf_test' && marker?.purpose === 'illapa-disposable' && marker.databaseOid === identity.oid && marker.expiresAt * 1000 > now && marker.expiresAt * 1000 <= now + 86400000, 'Disposable database marker required')
}
