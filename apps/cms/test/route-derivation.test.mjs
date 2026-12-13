import assert from 'node:assert/strict'
import test from 'node:test'
import { categoryPathname, maxCategoryDepth, normalizeSegment, ownerKey, pagePathname, routeImpact } from '../src/routing/derive.ts'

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
  assert.deepEqual(routeImpact(pages, renamed), { changes: [{ pageId: '1', from: '/destinos/cusco/machu-picchu/', to: '/destinos/cuzco/machu-picchu/' }], conflicts: [] })
  assert.deepEqual(routeImpact(pages, es), { changes: [], conflicts: [] })
})

test('route impact reports duplicate targets and collisions with routes kept by others', () => {
  const pages = [
    { id: 'a', profile: 'generic', slug: 'lago', primaryCategory: 'cusco', publishedPathname: '/destinos/cusco/lago/' },
    { id: 'b', profile: 'generic', slug: 'lago', primaryCategory: 'puno', publishedPathname: '/destinos/puno/lago/' },
    { id: 'c', profile: 'generic', slug: 'mercado', primaryCategory: 'cusco', publishedPathname: '/destinos/cusco/mercado/' },
  ]
  // Moving Puno under Cusco's segment makes a and b collide; c lands on a route an unrelated page keeps.
  const merged = new Map(es)
  merged.set('puno', { id: 'puno', slug: 'cusco-sur', parent: 'dest' })
  merged.set('cusco', { id: 'cusco', slug: 'cusco-sur', parent: 'dest' })
  const reserved = new Map([['/destinos/cusco-sur/mercado/', ownerKey('pages', 'other-page')], ['/destinos/cusco/lago/', ownerKey('pages', 'a')]])
  const report = routeImpact(pages, merged, reserved)
  assert.deepEqual(report.conflicts, [
    { pathname: '/destinos/cusco-sur/lago/', pageIds: ['a', 'b'], reason: 'duplicate-target' },
    { pathname: '/destinos/cusco-sur/mercado/', pageIds: ['c'], reason: 'reserved' },
  ])
  // A route the page itself already holds is not a conflict.
  assert.deepEqual(routeImpact([pages[0]], merged, new Map([['/destinos/cusco-sur/lago/', ownerKey('pages', 'a')]])).conflicts, [])
})

test('swapping routes between two pages is a conflict: outgoing routes stay reserved as history', () => {
  const swapTree = tree([['x', 'x'], ['y', 'y']])
  const pages = [
    { id: 'p1', profile: 'generic', slug: 'tour', primaryCategory: 'x', publishedPathname: '/x/tour/' },
    { id: 'p2', profile: 'generic', slug: 'tour', primaryCategory: 'y', publishedPathname: '/y/tour/' },
  ]
  const swapped = tree([['x', 'y'], ['y', 'x']])
  const reserved = new Map([['/x/tour/', ownerKey('pages', 'p1')], ['/y/tour/', ownerKey('pages', 'p2')]])
  const report = routeImpact(pages, swapped, reserved)
  assert.equal(report.changes.length, 2)
  assert.deepEqual(report.conflicts, [
    { pathname: '/x/tour/', pageIds: ['p2'], reason: 'reserved' },
    { pathname: '/y/tour/', pageIds: ['p1'], reason: 'reserved' },
  ])
  assert.deepEqual(routeImpact(pages, swapTree, reserved), { changes: [], conflicts: [] })
})

test('owners are compared by collection and document, including first publications', () => {
  // A historical route of tours/7 blocks pages/7, even before the page is published.
  const pages = [{ id: '7', profile: 'generic', slug: 'machu-picchu', primaryCategory: 'cusco', publishedPathname: null }]
  const reserved = new Map([['/destinos/cusco/machu-picchu/', ownerKey('tours', '7')]])
  assert.deepEqual(routeImpact(pages, es, reserved), { changes: [], conflicts: [{ pathname: '/destinos/cusco/machu-picchu/', pageIds: ['7'], reason: 'reserved' }] })
  assert.deepEqual(routeImpact(pages, es, new Map([['/destinos/cusco/machu-picchu/', ownerKey('pages', '7')]])).conflicts, [])
})
