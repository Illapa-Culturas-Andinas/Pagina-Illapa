import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jsonLd, structuredData } from '../src/lib/structured-data.ts'

const absolute = url => 'https://cms.example' + url
const base = {
  id: 1,
  title: 'Cusco 7 días',
  path: '/tours/cusco/',
  url: 'https://illapa.example/es/tours/cusco/',
  template: 'tour',
  seo: { title: 'Cusco', description: 'Siete días', noindex: false },
  alternates: [],
  category: { title: 'Tours', path: '/tours/' },
  image: { url: '/m/a.webp', alt: '', width: 1, height: 1 },
}

test('un tour declara su ruta de migas, el viaje con precio y sus preguntas', () => {
  const things = structuredData(
    {
      ...base,
      components: [
        { type: 'tour-facts', id: 'f', priceFrom: 900, currency: 'USD', days: 7 },
        {
          type: 'itinerary',
          id: 'i',
          days: [
            { title: 'Día 1', images: [] },
            { title: 'Día 2', images: [] },
          ],
        },
        { type: 'faq', id: 'q', items: [{ question: '¿Incluye Machu Picchu?', answer: 'Sí.' }] },
      ],
    },
    { name: 'Acme · Español', legalName: 'Acme Viajes' },
    absolute,
  )
  assert.equal(things[1].provider.name, 'Acme Viajes', 'el nombre de la empresa sale del sitio, no del código')
  assert.deepEqual(
    things.map(thing => thing['@type']),
    ['BreadcrumbList', 'TouristTrip', 'FAQPage'],
  )
  assert.deepEqual(
    things[0].itemListElement.map(entry => entry.item),
    ['https://illapa.example/es/', 'https://illapa.example/es/tours/', 'https://illapa.example/es/tours/cusco/'],
  )
  assert.deepEqual(things[1].offers, {
    '@type': 'Offer',
    price: 900,
    priceCurrency: 'USD',
    url: base.url,
    availability: 'https://schema.org/InStock',
  })
  assert.deepEqual(things[1].image, ['https://cms.example/m/a.webp'])
  assert.equal(things[1].itinerary.itemListElement.length, 2)
})

test('la portada no lleva migas, un artículo es Article y nada se inventa', () => {
  assert.deepEqual(
    structuredData(
      { ...base, path: '/', url: 'https://illapa.example/es/', template: 'home', category: undefined, components: [] },
      null,
      absolute,
    ),
    [],
  )
  const article = structuredData(
    { ...base, template: 'blog', publishedAt: '2025-05-30T00:00:00.000Z', components: [] },
    null,
    absolute,
  )
  assert.deepEqual(
    article.map(thing => thing['@type']),
    ['BreadcrumbList', 'Article'],
  )
  assert.equal(article[1].datePublished, '2025-05-30T00:00:00.000Z')
  const noPrice = structuredData(
    { ...base, components: [{ type: 'tour-facts', id: 'f', currency: 'USD', days: 2 }] },
    null,
    absolute,
  )
  assert.equal('offers' in noPrice[1], false, 'sin precio no hay oferta')
  assert.equal(jsonLd({ name: '</script><script>alert(1)' }).includes('</script>'), false)
})
