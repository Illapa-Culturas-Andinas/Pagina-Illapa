import assert from 'node:assert/strict'
import test from 'node:test'
import { activeSiteCookie, activeSiteCookieHeader, activeSiteKey, narrowToActiveSite, requireBrowserOrigin } from '../src/editorial/activeSite.ts'

test('the active site preference is read only from a single well-formed cookie', () => {
  assert.equal(activeSiteKey(`theme=dark; ${activeSiteCookie}=illapa-es`), 'illapa-es')
  assert.equal(activeSiteKey(null), null)
  assert.equal(activeSiteKey('other=illapa-es'), null)
  for (const bad of ['ILLAPA-ES', 'illapa_es', '1illapa', "illapa-es' OR 1=1", 'illapa--es', 'a'.repeat(65), '']) {
    assert.equal(activeSiteKey(`${activeSiteCookie}=${bad}`), null, bad)
  }
  // Duplicates (path shadowing or injection) are ambiguous and ignored.
  assert.equal(activeSiteKey(`${activeSiteCookie}=illapa-es; ${activeSiteCookie}=illapa-pt`), null)
  assert.equal(activeSiteKey(`${activeSiteCookie}=illapa-es; x=${'y'.repeat(9000)}`), null)
})

test('the preference narrows membership scope and can never widen it', () => {
  const members = [1, 2]
  assert.deepEqual(narrowToActiveSite(members, null, false), [1, 2], 'no preference keeps membership scope')
  assert.deepEqual(narrowToActiveSite(members, { id: 2 }, true), [2])
  assert.deepEqual(narrowToActiveSite(members, null, true), [], 'preference for an inaccessible site fails closed')
  assert.deepEqual(narrowToActiveSite(members, { id: 3 }, true), [], 'a non-member site is never added')
  assert.deepEqual(narrowToActiveSite([], { id: 1 }, true), [])
})

test('archived active sites yield an empty scope', () => {
  assert.deepEqual(narrowToActiveSite([1, 2], { id: 2, status: 'archived' }, true), [])
  assert.deepEqual(narrowToActiveSite([1, 2], { id: 2, status: 'draft' }, true), [2])
})

test('selection requires a same-host browser origin; http only on loopback', () => {
  assert.deepEqual(requireBrowserOrigin('https://cms.example.org', 'cms.example.org'), { secure: true })
  assert.deepEqual(requireBrowserOrigin('http://127.0.0.1:3001', '127.0.0.1:3001'), { secure: false })
  assert.deepEqual(requireBrowserOrigin('http://localhost:3001', 'localhost:3001'), { secure: false })
  for (const [origin, host] of [[null, 'cms.example.org'], ['null', 'cms.example.org'], ['https://evil.test', 'cms.example.org'],
    ['http://cms.example.org', 'cms.example.org'], ['https://cms.example.org/path', 'cms.example.org'], ['https://cms.example.org', null]]) {
    assert.throws(() => requireBrowserOrigin(origin, host), String(origin))
  }
})

test('the cookie is HttpOnly, SameSite=Strict, path-wide and rejects invalid keys', () => {
  const header = activeSiteCookieHeader('illapa-pt', false)
  assert.match(header, /^illapa-active-site=illapa-pt; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+$/)
  assert.match(activeSiteCookieHeader('illapa-pt', true), /; Secure$/)
  assert.throws(() => activeSiteCookieHeader('illapa-pt\r\nSet-Cookie: x=1', false))
})
