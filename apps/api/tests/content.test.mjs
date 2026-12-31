import assert from 'node:assert/strict'
import test from 'node:test'
import { URL } from 'node:url'
import { UpstreamError } from '../dist/core/upstream.js'
import { ContentClient } from '../dist/modules/content/content.client.js'
import { ContentController } from '../dist/modules/content/content.controller.js'
import { ContentService } from '../dist/modules/content/content.service.js'
import { plainText } from '../dist/modules/content/content.text.js'
import { against, fails, guardWith, reply, sites } from './integrations.mjs'

const cms = 'https://cms.example.test'
const web = 'https://es.example.test'
const photo = { url: '/media/a.webp', alt: 'Foto', width: 800, height: 600 }
const hosted = {
  ...photo,
  url: 'https://img.example.test/a.webp',
  variants: [{ url: '/media/a-400.webp', width: 400 }],
}
const text = value => ({ type: 'text', text: value })
const paragraph = (...children) => ({ type: 'paragraph', children })
const shown = {
  id: 7,
  title: 'Cusco',
  path: '/tours/cusco/',
  url: `${web}/tours/cusco/`,
  topics: [{ title: 'Cultura', path: '/tours/cultura/' }],
}
const card = { ...shown, siteId: 'site-es' }
const tourPage = {
  siteId: 'site-es',
  page: {
    ...shown,
    template: 'tour',
    image: hosted,
    category: { title: 'Tours', path: '/tours/' },
    seo: { title: 'Cusco', noindex: false },
    alternates: [{ locale: 'en', url: 'https://en.example.test/tours/cusco/' }],
    components: [
      { type: 'tour-facts', days: 7, nights: 6, priceFrom: 900, currency: 'USD' },
      { type: 'rich-text', body: [paragraph(text('Un viaje.'))] },
      {
        type: 'itinerary',
        days: [
          { title: 'Llegada', images: [photo] },
          { title: 'Salida', images: [] },
        ],
      },
      { type: 'includes', included: ['Guía'], excluded: ['Vuelos'] },
      { type: 'pricing', currency: 'USD', rows: [{ label: 'Doble', price: 900 }] },
      { type: 'faq', items: [{ question: '¿Altura?', answer: 'Sí' }] },
      { type: 'gallery', images: [photo] },
      { type: 'cta', title: 'Escríbanos', links: [{ label: 'Contacto', url: '/contacto/' }] },
    ].map((component, index) => ({ id: `c${index}`, ...component })),
  },
}
const guide = { ...tourPage, page: { ...tourPage.page, id: 8, template: 'blog' } }

/** Un CMS de mentira: anota lo que se le pide y responde lo que le toque. */
function backend() {
  const seen = []
  const answers = {
    '/api/public/site': () => ({
      siteId: 'site-es',
      locale: 'es',
      name: 'Sitio',
      markets: [{ siteId: 'site-es', locale: 'es', name: 'Sitio', url: web }],
      contact: { email: 'a@example.test' },
      social: [],
      secreto: 'no debe salir',
    }),
    '/api/public/pages': () => ({ items: [{ ...card, template: 'tour', facts: { days: 7 } }], next: 7, more: true }),
    '/api/public/document': url => {
      const found = { 7: tourPage, 8: guide }[url.searchParams.get('id')]
      if (!found) throw new UpstreamError('status', 404)
      return found
    },
    '/api/public/categories': () => ({
      items: [{ id: 1, siteId: 'site-es', title: 'Tours', path: '/tours/', url: `${web}/tours/`, parentId: null }],
    }),
  }
  const upstream = {
    async json(address, headers) {
      seen.push({ address, headers })
      const url = new URL(address)
      return answers[url.pathname](url)
    },
  }
  return { seen, answers, upstream }
}

function setup(scopes = ['content:read']) {
  const { seen, answers, upstream } = backend()
  const clock = { now: 0 }
  const client = new ContentClient({ url: 'http://cms', readerSecret: 'lector' }, upstream, () => clock.now)
  const { guard, keyed } = guardWith({ todo: { scopes }, solo: { scopes, sites: ['site-en'] } })
  return { seen, answers, clock, keyed, api: new ContentController(guard, new ContentService(client, cms)) }
}

test('lo publicado sale con la forma del contrato y sin nada de más', async () => {
  const { api, keyed, seen } = setup()
  const all = await api.sites(keyed.todo, reply())
  assert.equal(against('SitesList', all), null)
  assert.doesNotMatch(JSON.stringify(all), /secreto/)
  assert.equal(seen[0].headers['X-Platform-Reader'], 'lector')
  assert.equal(against('CategoriesList', await api.categories(keyed.todo, reply(), {})), null)

  const list = await api.tours(keyed.todo, reply(), { minDays: '5', search: 'cusco', limit: '1' })
  assert.equal(against('ToursPage', list), null)
  assert.deepEqual([list.items[0].days, list.items[0].nights, list.next, list.more], [7, null, '7', true])
  const asked = new URL(seen.at(-1).address).searchParams
  assert.deepEqual(Object.fromEntries(asked), {
    sites: sites.join(),
    template: 'tour',
    search: 'cusco',
    minDays: '5',
    limit: '1',
  })
  const pages = await api.pages(keyed.todo, reply(), {
    siteId: 'site-es',
    type: 'blog',
    updatedAfter: '2026-01-01T00:00:00Z',
  })
  assert.equal(against('PagesPage', pages), null)
})

test('la ficha de un tour junta sus componentes, con direcciones completas', async () => {
  const { api, keyed } = setup()
  const body = await api.tour(keyed.todo, reply(), { id: '7' })
  assert.equal(against('TourReply', body), null)
  const { item } = body
  assert.deepEqual([item.description, item.included, item.excluded], ['Un viaje.', ['Guía'], ['Vuelos']])
  assert.deepEqual(
    item.itinerary.map(({ day, title }) => [day, title]),
    [
      [1, 'Llegada'],
      [2, 'Salida'],
    ],
  )
  assert.equal(item.itinerary[0].images[0].url, `${cms}/media/a.webp`)
  assert.equal(item.image.url, hosted.url)
  assert.equal(item.image.variants[0].url, `${cms}/media/a-400.webp`)
  assert.equal(item.category.url, `${web}/tours/`)
  assert.deepEqual(item.prices, [{ label: 'Doble', price: 900, currency: 'USD', note: null }])
  assert.equal(item.translations[0].language, 'en')
})

test('una página conserva sus componentes: las imágenes cuelgan del CMS y los enlaces, del sitio', async () => {
  const { api, keyed } = setup()
  const body = await api.page(keyed.todo, reply(), { id: '8' })
  assert.equal(against('PageReply', body), null)
  const of = type => body.item.components.find(component => component.type === type)
  assert.equal(of('gallery').images[0].url, `${cms}/media/a.webp`)
  assert.equal(of('cta').links[0].url, `${web}/contacto/`)
})

test('lo que la clave no abarca, no existe; lo mal pedido se rechaza después de la clave', async () => {
  const { api, keyed } = setup()
  await assert.rejects(api.tour(keyed.solo, reply(), { id: '7' }), fails('not_found', 404))
  await assert.rejects(api.tour(keyed.todo, reply(), { id: '8' }), fails('not_found', 404), 'no es un tour')
  await assert.rejects(api.page(keyed.todo, reply(), { id: '99' }), fails('not_found', 404))
  await assert.rejects(api.tours(keyed.solo, reply(), { siteId: 'site-es' }), fails('site_denied', 403))
  for (const bad of [
    { limit: '0' },
    { limit: '101' },
    { after: 'x' },
    { otro: '1' },
    { type: 'blog' },
    { updatedAfter: '2026-13-45T00:00:00Z' },
  ])
    await assert.rejects(api.tours(keyed.todo, reply(), bad), fails('invalid_request', 400), JSON.stringify(bad))
  await assert.rejects(api.pages(keyed.todo, reply(), { minDays: '2' }), fails('invalid_request', 400))
  await assert.rejects(api.page(keyed.todo, reply(), { id: 'x' }), fails('invalid_request', 400))
  const { api: closed, keyed: without } = setup(['leads:read'])
  await assert.rejects(closed.tours(without.todo, reply(), { limit: '0' }), fails('insufficient_scope', 403))
})

test('una lectura se reutiliza un minuto; un fallo no se recuerda', async () => {
  const { api, keyed, seen, clock, answers } = setup()
  await Promise.all([api.page(keyed.todo, reply(), { id: '8' }), api.page(keyed.todo, reply(), { id: '8' })])
  assert.equal(seen.length, 1)
  clock.now = 60_001
  await api.page(keyed.todo, reply(), { id: '8' })
  assert.equal(seen.length, 2)
  const works = answers['/api/public/categories']
  answers['/api/public/categories'] = () => {
    throw new UpstreamError('status', 500)
  }
  await assert.rejects(api.categories(keyed.todo, reply(), {}), fails('temporarily_unavailable', 503))
  answers['/api/public/categories'] = works
  assert.equal((await api.categories(keyed.todo, reply(), {})).items.length, 1)
  await assert.rejects(new ContentService(null, '').sites(sites), fails('content_off', 503))
})

test('la memoria de lecturas tiene un tope', async () => {
  const { seen, upstream } = backend()
  const client = new ContentClient({ url: 'http://cms' }, upstream, () => 0)
  for (let n = 1; n <= 501; n++) await client.pages({ after: n })
  await client.pages({ after: 501 })
  assert.equal(seen.length, 501)
  await client.pages({ after: 1 })
  assert.equal(seen.length, 502, 'la más antigua salió')
  assert.deepEqual(seen[0].headers, {})
})

test('el texto enriquecido pasa a texto plano', () => {
  const link = { type: 'link', url: '/x/', children: [text('enlace')] }
  assert.equal(
    plainText([
      { type: 'heading', level: 2, children: [text('Título')] },
      paragraph(text('Un '), link, { type: 'break' }, text('más')),
      paragraph(text(' ')),
      { type: 'list', ordered: false, items: [[text('a')], [text('b')]] },
    ]),
    'Título\n\nUn enlace\nmás\n\n- a\n- b',
  )
})
