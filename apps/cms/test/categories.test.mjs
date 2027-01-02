// Categorías en el panel: el árbol, la búsqueda, el filtro de páginas y dónde nace cada página.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { categoryTree, search, trailTo, without } from '../src/admin/categories/tree.ts'
import { blockHints } from '../src/admin/pages/blockHints.ts'
import { newPageUrl, onlyCategoryValue, pagesUrl } from '../src/admin/shared/listFilter.ts'
import { messagesFor } from '../src/admin/shared/messages.ts'
import { categoryFromQuery } from '../src/collections/categories/defaults.ts'

const list = [
  { id: 1, title: 'Tours', path: '/tours/' },
  { id: 2, title: 'Trekking', path: '/tours/trekking/', parent: 1 },
  { id: 3, title: 'Cusco', path: '/tours/cusco/', parent: { id: 1 } },
  { id: 4, title: 'Cortos', path: '/tours/trekking/cortos/', parent: 2 },
  { id: 5, title: 'Atractivos turísticos', path: '/atractivos/' },
  { id: 6, title: 'Cusco', path: '/atractivos/cusco/', parent: 5 },
]
const pages = new Map([
  [1, 1],
  [2, 3],
  [4, 2],
])
const titles = nodes => nodes.map(({ title, children }) => (children.length ? [title, titles(children)] : title))

test('categorías: cada una con sus subcategorías dentro y la suma de sus páginas', () => {
  const tree = categoryTree(list, pages)
  assert.deepEqual(titles(tree), [
    ['Atractivos turísticos', ['Cusco']],
    ['Tours', ['Cusco', ['Trekking', ['Cortos']]]],
  ])
  const tours = tree[1]
  assert.equal(tours.pages, 6)
  assert.deepEqual([...tours.ids].sort(), [1, 2, 3, 4])
  assert.deepEqual(
    trailTo(tree, 4).map(({ id }) => id),
    [1, 2, 4],
  )
  assert.deepEqual(trailTo(tree, 99), [])
  assert.deepEqual(trailTo(tree, null), [])
  assert.deepEqual(titles(without(tree, 2))[1], ['Tours', ['Cusco']], 'no puede ir dentro de sí misma')
})

test('categorías: ninguna desaparece aunque su superior falte o se contengan en círculo', () => {
  const shown = categoryTree([
    { id: 1, title: 'A', parent: 2 },
    { id: 2, title: 'B', parent: 1 },
    { id: 3, title: 'C', parent: 50 },
  ])
  assert.deepEqual(shown.flatMap(({ ids }) => ids).sort(), [1, 2, 3])
})

test('categorías: la búsqueda ignora acentos y conserva la categoría de cada resultado', () => {
  const tree = categoryTree(list)
  assert.deepEqual(titles(search(tree, 'cusco')), [
    ['Atractivos turísticos', ['Cusco']],
    ['Tours', ['Cusco']],
  ])
  assert.deepEqual(titles(search(tree, 'TURISTICOS')), [['Atractivos turísticos', ['Cusco']]])
  assert.equal(search(tree, ' ').length, 2)
  assert.deepEqual(search(tree, 'nada'), [])
})

test('páginas: el filtro por categoría se lee igual que se escribe y no se confunde con el de una sección', () => {
  const only = options => onlyCategoryValue(new URLSearchParams(pagesUrl(options).split('?')[1]))
  assert.deepEqual(only({ category: [1, 2], status: 'draft' }), ['1', '2'])
  assert.equal(only({ category: 'none' }), 'none')
  assert.equal(only({ template: 9, categories: [3, 4] }), undefined)
  assert.equal(only({}), undefined)
  assert.equal(newPageUrl('tour', 3), '/admin/collections/pages/create?template=tour&category=3')
})

test('una página nueva nace en su sección, o en la categoría desde la que se creó, siempre del sitio activo', async () => {
  const all = [
    { id: 1, site: 2, path: '/tours/' },
    { id: 5, site: 2, path: '/atractivos/' },
    { id: 7, site: 3, path: '/tours/' },
  ]
  const ask = (query, cookie = 'cms-site=2') => ({
    query,
    user: { role: 'admin' },
    headers: new Headers({ cookie }),
    payload: {
      find: async ({ where: { and } }) => ({
        docs: all.filter(
          ({ id, site, path }) =>
            site === and[0].site.equals && (and[1].id ? id === and[1].id.equals : and[1].path.in.includes(path)),
        ),
      }),
    },
  })
  assert.equal(await categoryFromQuery(ask({ template: 'tour' }), 'category'), 1)
  assert.equal(await categoryFromQuery(ask({ template: 'destination' }), 'category'), 5)
  assert.equal(await categoryFromQuery(ask({ template: 'blog' }), 'category'), undefined)
  assert.equal(await categoryFromQuery(ask({ template: 'tour', category: '5' }), 'category'), 5)
  assert.equal(await categoryFromQuery(ask({ category: '7' }), 'category'), undefined, 'es de otro sitio')
  assert.equal(await categoryFromQuery(ask({ parent: '1' }), 'parent'), 1)
  assert.equal(await categoryFromQuery(ask({ template: 'tour' }), 'parent'), undefined)
  assert.equal(await categoryFromQuery(ask({ template: 'tour' }, ''), 'category'), undefined)
})

test('ayudas del panel: los tres idiomas dicen cuántas hay y qué es cada bloque', () => {
  for (const language of ['es', 'en', 'pt']) {
    const text = messagesFor(language)
    for (const say of [text.subcategories, text.pagesCount]) {
      assert.equal(new Set([0, 1, 2].map(say)).size, 3)
      assert.match(say(37), /\b37\b/)
    }
    assert.match(text.marked(2), /2/)
    for (const say of [text.newSubcategory, text.subcategoryOf, text.allOf, text.categoryAddress])
      assert.match(say('Trekking'), /Trekking/)
    for (const hint of Object.values(blockHints)) assert.ok(hint[language])
  }
})
