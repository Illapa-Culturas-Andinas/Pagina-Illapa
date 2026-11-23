import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parsePublicQuery, PublicReadError } from '../src/public/query.ts'

const url = (query) => `http://untrusted.example/public/v1/content?${query}`
test('public v1 uses explicit site allowlist and normalizes routes', () => {
  assert.deepEqual(parsePublicQuery(url('siteId=ter10-en&pathname=%2FTOURS%2Ffixture'), 'ter10-en,other-en'), { siteId: 'ter10-en', pathname: '/tours/fixture/' })
  assert.throws(() => parsePublicQuery(url('siteId=ter10-en&pathname=%2F'), ''), error => error instanceof PublicReadError && error.status === 503)
  assert.throws(() => parsePublicQuery(url('siteId=other-en&pathname=%2F'), 'ter10-en'), error => error instanceof PublicReadError && error.status === 404)
})
test('public v1 rejects ambiguous or malformed query and does not use Host', () => {
  for (const query of ['siteId=ter10-en&siteId=other-en&pathname=%2F', 'siteId=ter10-en&pathname=%2F&token=secret', 'siteId=ter10-en&pathname=%2F%2561dmin', 'siteId=ter10-en&pathname=https%3A%2F%2Fevil.test']) {
    assert.throws(() => parsePublicQuery(url(query), 'ter10-en'), error => error instanceof PublicReadError && error.status === 400)
  }
})
