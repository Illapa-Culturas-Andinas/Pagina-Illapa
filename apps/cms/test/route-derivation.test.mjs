import assert from 'node:assert/strict'
import test from 'node:test'
import { categoryPathname, maxCategoryDepth, normalizeSegment, pagePathname, routeImpact } from '../src/routing/derive.ts'

const tree = entries => new Map(entries.map(([id, slug, parent = null]) => [id, { id, slug, parent }]))
const es = tree([['dest', 'destinos'], ['cusco', 'cusco', 'dest'], ['puno', 'puno', 'dest'], ['blog', 'blog']])

test('pages derive their canonical route from the primary category chain', () => {
  assert.equal(pagePathname({ profile: 'destination', slug: 'machu-picchu', primaryCategory: 'cusco' }, es), '/destinos/cusco/machu-picchu/')
  assert.equal(pagePathname({ profile: 'generic', slug: 'machu-picchu', primaryCategory: 'dest' }, es), '/destinos/machu-picchu/')
  assert.equal(pagePathname({ profile: 'institutional', slug: 'nosotros', primaryCategory: null }, es), '/nosotros/')
  assert.equal(pagePathname({ profile: 'home', slug: '', primaryCategory: null }, es), '/')
  assert.equal(pagePathname({ profile: 'category-landing', slug: 'x', primaryCategory: 'cusco' }, es), '/destinos/cusco/')
  assert.equal(categoryPathname('cusco', es), '/destinos/cusco/')
})

test('segments are normalized deterministically and invalid ones are rejected', () => {
  assert.equal(normalizeSegment('  Gastronomía Andina '), 'gastronomia-andina')
  assert.equal(normalizeSegment('Ñandú_y--Cóndor'), 'nandu-y-condor')
  for (const bad of ['', '---', '\u0000x', 'a'.repeat(81), 42, null]) assert.throws(() => normalizeSegment(bad))
})

test('reserved technical routes cannot be produced', () => {
  for (const slug of ['admin', 'api', 'sitemap-1']) {
    assert.throws(() => pagePathname({ profile: 'generic', slug, primaryCategory: null }, es), /reservada/)
  }
  // Below a category the same word is an ordinary segment.
  assert.equal(pagePathname({ profile: 'generic', slug: 'api', primaryCategory: 'blog' }, es), '/blog/api/')
})

test('cycles, missing categories, excessive depth and incoherent profiles fail closed', () => {
  const cyclic = tree([['a', 'a', 'b'], ['b', 'b', 'a']])
  assert.throws(() => categoryPathname('a', cyclic), err => err.code === 'cycle')
  assert.throws(() => categoryPathname('ghost', es), err => err.code === 'missing-category')
  const deep = tree(Array.from({ length: maxCategoryDepth + 1 }, (_, i) => [String(i), 'n' + i, i ? String(i - 1) : null]))
  assert.equal(categoryPathname(String(maxCategoryDepth - 1), deep).split('/').filter(Boolean).length, maxCategoryDepth)
  assert.throws(() => categoryPathname(String(maxCategoryDepth), deep), err => err.code === 'too-deep')
  assert.throws(() => pagePathname({ profile: 'home', slug: '', primaryCategory: 'dest' }, es), err => err.code === 'home-with-category')
  assert.throws(() => pagePathname({ profile: 'category-landing', slug: 'x', primaryCategory: null }, es), err => err.code === 'landing-without-category')
})

test('route impact lists only published pages whose canonical route would change', () => {
  const pages = [
    { id: '1', profile: 'destination', slug: 'machu-picchu', primaryCategory: 'cusco', publishedPathname: '/destinos/cusco/machu-picchu/' },
    { id: '2', profile: 'destination', slug: 'titicaca', primaryCategory: 'puno', publishedPathname: '/destinos/puno/titicaca/' },
    { id: '3', profile: 'generic', slug: 'borrador', primaryCategory: 'cusco', publishedPathname: null },
  ]
  const renamed = new Map(es)
  renamed.set('cusco', { id: 'cusco', slug: 'cuzco', parent: 'dest' })
  assert.deepEqual(routeImpact(pages, renamed), [{ pageId: '1', from: '/destinos/cusco/machu-picchu/', to: '/destinos/cuzco/machu-picchu/' }])
  assert.deepEqual(routeImpact(pages, es), [])
})
