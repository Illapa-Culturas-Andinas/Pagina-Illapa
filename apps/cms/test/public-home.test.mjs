import assert from 'node:assert/strict'
import test from 'node:test'
import { publicHome } from '../src/public/home.ts'

const root = new URLSearchParams({ siteId: 'illapa-en', pathname: '/' })

test('invalid home arguments are rejected before reading the database', async () => {
  for (const query of [
    '', 'siteId=illapa-en', 'pathname=/', 'siteId=Illapa-en&pathname=/',
    'siteId=illapa-en&pathname=/api/', 'siteId=illapa-en&pathname=//example.test',
    'siteId=illapa-en&siteId=illapa-es&pathname=/', 'siteId=illapa-en&pathname=/&pathname=/es/',
  ]) {
    const response = await publicHome({ searchParams: new URLSearchParams(query) })
    assert.equal(response.status, 400, query)
  }
})

test('database failures return a generic status and log message', async () => {
  const logs = []
  const payload = {
    db: { drizzle: { async execute() { throw new Error('private-connection-sentinel') } } },
    logger: { error: (...args) => logs.push(args) },
  }
  const response = await publicHome({ searchParams: root, payload })
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { error: 'Public home unavailable' })
  assert.deepEqual(logs, [['Public home query failed']])
})
