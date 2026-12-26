import assert from 'node:assert/strict'
import { test } from 'node:test'
import { anchorsOf, factsOf, kindOf, layoutOf, overviewOf } from '../src/components/page/layout.ts'

const block = (type, id = type) => ({ type, id })
const types = list => list.map(component => component.id)

test('la portada del sitio y las páginas libres van a todo el ancho, en su orden', () => {
  const components = [block('hero'), block('stats'), block('page-cards'), block('contact')]
  for (const template of ['home', 'category', null]) {
    const layout = layoutOf({ template, components })
    assert.deepEqual(types(layout.top), ['hero', 'stats', 'page-cards', 'contact'], String(template))
    assert.deepEqual([layout.main, layout.aside, layout.bottom], [[], [], []])
  }
})

test('un tour reparte sus componentes: portada y datos arriba, contenido, contacto al lado y relacionados abajo', () => {
  const layout = layoutOf({
    template: 'tour',
    components: [
      'hero',
      'tour-facts',
      'rich-text',
      'itinerary',
      'includes',
      'pricing',
      'faq',
      'contact',
      'page-cards',
    ].map(type => block(type)),
  })
  assert.deepEqual(types(layout.top), ['hero', 'tour-facts'])
  assert.deepEqual(types(layout.main), ['rich-text', 'itinerary', 'includes', 'pricing', 'faq'])
  assert.deepEqual(types(layout.aside), ['contact'])
  assert.deepEqual(types(layout.bottom), ['page-cards'])
  assert.deepEqual(anchorsOf(layout.main), ['details', 'itinerary', 'included', 'prices', 'faq'])
})

test('un componente de ancho completo en medio del contenido se queda en la columna', () => {
  const layout = layoutOf({
    template: 'blog',
    components: [
      block('hero'),
      block('rich-text', 'a'),
      block('cta'),
      block('rich-text', 'b'),
      block('reviews'),
      block('page-cards'),
    ],
  })
  assert.deepEqual(types(layout.main), ['a', 'cta', 'b'])
  assert.deepEqual(types(layout.bottom), ['reviews', 'page-cards'])
  assert.deepEqual(layout.aside, [], 'sin contacto no hay barra lateral')
  assert.deepEqual(anchorsOf(layout.main), ['details'], 'un ancla por tipo, sin repetir')
})

test('los datos del tour se leen de su componente', () => {
  assert.equal(factsOf([block('hero')]), undefined)
  assert.equal(factsOf([block('hero'), { type: 'tour-facts', id: 'f', days: 7, currency: 'USD' }]).days, 7)
})

test('cualquier plantilla nueva del CMS tiene una maquetación: las de lectura, con barra lateral', () => {
  assert.deepEqual(
    [
      'home',
      'tour',
      'category',
      'destination',
      'blog',
      'guide',
      'attraction',
      'culture',
      'festivity',
      'una-nueva',
      null,
    ].map(template => kindOf(template)),
    ['home', 'tour', 'listing', 'listing', 'article', 'article', 'article', 'article', 'article', 'article', 'free'],
  )
  const layout = layoutOf({ template: 'attraction', components: [block('hero'), block('rich-text'), block('contact')] })
  assert.deepEqual([types(layout.main), types(layout.aside)], [['rich-text'], ['contact']])
  assert.deepEqual(types(layoutOf({ template: 'destination', components: [block('hero'), block('faq')] }).top), [
    'hero',
    'faq',
  ])
})

test('el listado del blog tiene su propia forma; las demás categorías, no', () => {
  assert.equal(kindOf('category', '/blog/'), 'journal')
  assert.equal(kindOf('category', '/blog/consejos/'), 'journal')
  assert.equal(kindOf('category', '/destinations/'), 'listing')
  assert.equal(kindOf('blog', '/blog/que-llevar/'), 'article')
})

test('el resumen de un tour es el primer texto de su columna; sin él, o en otra página, no hay', () => {
  const components = [block('hero'), block('tour-facts'), block('rich-text', 'a'), block('rich-text', 'b')]
  assert.equal(overviewOf({ template: 'tour', components }), 'a')
  assert.equal(overviewOf({ template: 'guide', components }), undefined)
  assert.equal(overviewOf({ template: 'tour', components: components.slice(0, 2) }), undefined)
})
