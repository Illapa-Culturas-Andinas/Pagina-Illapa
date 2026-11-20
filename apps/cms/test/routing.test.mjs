import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizePathname } from '../src/routing/pathname.ts'

test('router contract normalizes case, separators, trailing slash and root', () => {
  assert.equal(normalizePathname('/Peru_Tours//Cusco--Tours'), '/peru-tours/cusco-tours/')
  assert.equal(normalizePathname('/'), '/')
  assert.equal(normalizePathname('/a/'), '/a/')
})
test('reject absolute, encoded, traversal, ambiguous and technical paths', () => {
  for (const path of ['https://example.test/a', '//example.test/a', '/a?b', '/a#b', '/a\\b', '/a/../b', '/a/./b', '/%2e%2e/a', '/%252fapi', '/a\x00b', '/a\nb', '/a b', '/á', '/admin/', '/ADMIN/a', '/api', '/_next/static', '/robots.txt', '/sitemap.xml', '/sitemap-news.xml', '/favicon.ico']) assert.throws(() => normalizePathname(path), path)
})
