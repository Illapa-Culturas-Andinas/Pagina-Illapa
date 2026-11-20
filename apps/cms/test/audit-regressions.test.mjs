import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assertHomeRoute, normalizePathname } from '../src/routing/pathname.ts'
import { validateLexical } from '../src/editorial/lexical.ts'
import { snapshot } from '../src/admin/draftState.ts'
import { structuredBody } from './structured-fixture.mjs'

test('home and root are equivalent, including incomplete and non-page input', () => {
  assert.doesNotThrow(() => assertHomeRoute('pages', { pathname: '/', pageKind: 'home' }))
  assert.doesNotThrow(() => assertHomeRoute('pages', { pathname: '/hub/', pageKind: 'commercial-hub' }))
  for (const collection of ['pages', 'tours', 'articles', 'destinations', 'experiences']) {
    for (const pathname of ['/home/', '/index/', null, undefined]) assert.throws(() => assertHomeRoute('pages', { pathname, pageKind: 'home' }))
    if (collection !== 'pages') assert.throws(() => assertHomeRoute(collection, { pathname: '/' }))
  }
  assert.throws(() => assertHomeRoute('pages', { pathname: '/', pageKind: 'institutional' }))
})
test('normalized accepted paths are idempotent and match the SQL CHECK grammar', () => {
  for (const input of ['/Peru_Tours//Cusco--Tours', '/a.b/', '/', '/cusco-tours/', '/destinations/cusco/', '/experiences/trekking/']) {
    const value = normalizePathname(input)
    assert.equal(normalizePathname(value), value)
    assert.ok(value === '/' || /^\/([a-z0-9][a-z0-9.-]*\/)+$/.test(value))
  }
  for (const path of ['/.hidden/', '/a/.hidden/']) assert.throws(() => normalizePathname(path))
})
test('full Lexical tree validates without mutation, with stable internal references', () => {
  const body = structuredBody(12), before = structuredClone(body)
  assert.deepEqual(validateLexical(body, 'body', true), [{ collection: 'pages', id: '12', path: 'body.root.children.6.children.0' }])
  assert.deepEqual(body, before)
  assert.equal(snapshot(body), snapshot(JSON.parse(JSON.stringify(body))))
})
test('reject scripts, external links, populated references, malformed structure and styling', () => {
  const mutations = [
    b => { b.root.children[6].children[0].fields.linkType = 'custom'; b.root.children[6].children[0].fields.url = 'javascript:alert(1)' },
    b => { b.root.children[6].children[0].fields.doc.value = { id: 12 } },
    b => { b.root.children[6].children[0].fields.doc.relationTo = 'users' },
    b => { b.root.children[0].tag = 'script' },
    b => { b.root.children[0].children[0].style = 'background:url(javascript:alert(1))' },
    b => { b.root.children[0].children[0].format = 'onmouseover' },
    b => { b.root.children[0].children[0].html = '<img onerror=alert(1)>' },
    b => { b.root.children[2].children = [{ type: 'text', version: 1, text: 'invalid' }] },
    b => { b.root.children[6].children[0].children = [{ type: 'root', version: 1, children: [] }] },
    b => { b.root.children[0].type = 'upload' },
  ]
  for (const mutate of mutations) { const body = structuredBody(12); mutate(body); assert.throws(() => validateLexical(body)) }
})
test('dirty comparison ignores object key order but includes node order, relations and formatting', () => {
  assert.equal(snapshot({ b: 2, a: 1 }), snapshot({ a: 1, b: 2 }))
  const body = structuredBody(12)
  for (const mutate of [b => b.root.children.reverse(), b => { b.root.children[0].tag = 'h3' }, b => { b.root.children[6].children[0].fields.doc.value = 13 }, b => { b.root.children[0].children[0].format = 1 }]) {
    const next = structuredClone(body); mutate(next); assert.notEqual(snapshot(next), snapshot(body))
  }
})
