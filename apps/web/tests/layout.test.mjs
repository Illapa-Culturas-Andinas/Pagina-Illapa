import assert from 'node:assert/strict'
import { test } from 'node:test'
import { anchorsOf, factsOf, filterable, kindOf, layoutOf, overviewOf } from '../src/components/page/layout.ts'
import { contentsOf } from '../src/lib/headings.ts'
import { trailOf } from '../src/lib/trail.ts'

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
  for (const root of ['/travel-guide/', '/guia-de-viaje/', '/guia-de-viagem/'])
    assert.equal(kindOf('category', root), 'journal')
  assert.equal(kindOf('category', '/destinations/'), 'listing')
  assert.equal(kindOf('experience', '/experiences/trekking/'), 'listing')
  assert.equal(kindOf('blog', '/blog/que-llevar/'), 'article')
})

test('el resumen de un tour es el primer texto de su columna; sin él, o en otra página, no hay', () => {
  const components = [block('hero'), block('tour-facts'), block('rich-text', 'a'), block('rich-text', 'b')]
  assert.equal(overviewOf({ template: 'tour', components }), 'a')
  assert.equal(overviewOf({ template: 'guide', components }), undefined)
  assert.equal(overviewOf({ template: 'tour', components: components.slice(0, 2) }), undefined)
})

test('las migas pasan por el pilar del menú y por la categoría, sin repetir ni contar la propia página', () => {
  const menu = [
    { label: 'Destinos', url: '/destinos/', children: [] },
    { label: 'Tours', url: '/tours-peru/', children: [{ label: 'Ofertas', url: '/ofertas-tours-peru/' }] },
  ]
  const trail = (path, category) => trailOf({ path, category }, menu).map(crumb => crumb.path)
  const cusco = { title: 'Cusco', path: '/destinos/cusco/' }
  assert.deepEqual(trail('/destinos/cusco/sacsayhuaman/', cusco), ['/destinos/', '/destinos/cusco/'])
  assert.deepEqual(trail('/destinos/cusco/', cusco), ['/destinos/'], 'una página pilar no se enlaza a sí misma')
  assert.deepEqual(trail('/tours-peru/cusco/', { title: 'Tours en el Perú', path: '/tours-peru/' }), ['/tours-peru/'])
  assert.deepEqual(trail('/destinos/'), [])
  assert.deepEqual(trail('/ofertas-tours-peru/'), ['/tours-peru/'], 'o cuelga del pilar que la lleva en su submenú')
  assert.deepEqual(trail('/ofertas-tours-peru/semana-santa/', { title: 'Ofertas', path: '/ofertas-tours-peru/' }), [
    '/tours-peru/',
    '/ofertas-tours-peru/',
  ])
  assert.deepEqual(trail('/nosotros/'), [], 'una página sin pilar cuelga de la portada')
  assert.deepEqual(trailOf({ path: '/destinos/cusco/', category: cusco }), [], 'sin menú no falla')
})

test('solo un artículo largo lleva índice, con un ancla por título', () => {
  const title = text => ({ type: 'heading', level: 2, children: [{ type: 'text', text }] })
  const article = titles => [{ type: 'rich-text', id: 'a', body: titles.map(title) }]
  assert.deepEqual(contentsOf(article(['Uno', 'Dos', 'Tres'])), [])
  assert.deepEqual(contentsOf(article(['¿Cuándo ir?', 'Cómo llegar', 'Altitud', 'Qué llevar']))[0], {
    id: 'cuando-ir',
    label: '¿Cuándo ir?',
  })
})

test('solo el listado automático de tours lleva filtros; una selección de tours es una página pilar', () => {
  const components = [{ type: 'page-cards', id: 'c', style: 'tours' }]
  assert.equal(filterable({ template: 'category', components }), true)
  assert.equal(filterable({ template: 'tour-hub', components }), false)
  assert.equal(kindOf('tour-hub', '/tours-machu-picchu/'), 'listing')
  assert.equal(kindOf('campaign', '/ofertas-tours-peru/semana-santa/'), 'tour')
  assert.equal(kindOf('campaigns', '/ofertas-tours-peru/'), 'listing')
  assert.equal(kindOf('category', '/viaje-responsable/'), 'journal')
})
