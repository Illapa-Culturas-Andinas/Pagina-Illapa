import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shareImage } from '../src/lib/share-image.ts'
import { jsonLd, structuredData } from '../src/lib/structured-data.ts'

const absolute = url => 'https://cms.example' + url
const base = {
  id: 1,
  title: 'Cusco 7 días',
  path: '/tours/cusco/',
  url: 'https://acme.example/es/tours/cusco/',
  template: 'tour',
  seo: { title: 'Cusco', ownTitle: false, description: 'Siete días', noindex: false },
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
  assert.equal(things[1].provider['@id'], 'https://acme.example/es/#organization', 'es la agencia de la portada')
  assert.equal(things[1].provider.name, 'Acme Viajes', 'el nombre de la empresa sale del sitio, no del código')
  assert.deepEqual(
    things.map(thing => thing['@type']),
    ['BreadcrumbList', 'TouristTrip', 'FAQPage'],
  )
  assert.deepEqual(
    things[0].itemListElement.map(entry => entry.item),
    ['https://acme.example/es/', 'https://acme.example/es/tours/', 'https://acme.example/es/tours/cusco/'],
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

test('la portada declara la organización; un artículo es Article con su autor; nada se inventa', () => {
  const home = structuredData(
    { ...base, path: '/', url: 'https://acme.example/es/', template: 'home', category: undefined, components: [] },
    {
      name: 'Acme · Español',
      legalName: 'Acme Viajes',
      locale: 'es',
      contact: { email: 'hola@acme.example' },
      social: [{ network: 'instagram', url: 'https://instagram.com/acme' }],
    },
    absolute,
  )
  assert.deepEqual(
    home.map(thing => thing['@type']),
    ['TravelAgency', 'WebSite'],
    'sin migas en la portada',
  )
  assert.deepEqual(home[0].sameAs, ['https://instagram.com/acme'], 'las redes identifican a la organización')
  const [agency] = structuredData(
    { ...base, path: '/', url: 'https://acme.example/', template: 'home', category: undefined, components: [] },
    {
      siteId: 'acme-en',
      name: 'Acme · English',
      legalName: 'Acme Viajes',
      taxId: '20123456789',
      contact: {},
      social: [],
      markets: [
        { siteId: 'acme-en', locale: 'en', name: 'Acme · English', url: 'https://acme.example' },
        { siteId: 'acme-pt', locale: 'pt', name: 'Acme · Português', url: 'https://acme-viagens.example' },
      ],
    },
    absolute,
  )
  assert.deepEqual(agency.sameAs, ['https://acme-viagens.example'], 'los demás dominios son la misma empresa')
  assert.deepEqual([agency.legalName, agency.taxID], ['Acme Viajes', '20123456789'])
  assert.equal(home[0].telephone, undefined, 'sin teléfono en el sitio, no se declara')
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
  assert.equal(article[1].author['@type'], 'Organization', 'sin autor, firma la organización')
  const signed = structuredData(
    {
      ...base,
      template: 'guide',
      publishedAt: '2025-05-30T00:00:00.000Z',
      reviewedAt: '2026-01-10T00:00:00.000Z',
      author: { name: 'Ana Quispe', role: 'Guía oficial de turismo' },
      components: [],
    },
    null,
    absolute,
  )[1]
  assert.deepEqual(signed.author, { '@type': 'Person', name: 'Ana Quispe', jobTitle: 'Guía oficial de turismo' })
  assert.equal(signed.dateModified, '2026-01-10T00:00:00.000Z', 'la fecha de revisión es la de modificación')
  const noPrice = structuredData(
    { ...base, components: [{ type: 'tour-facts', id: 'f', currency: 'USD', days: 2 }] },
    null,
    absolute,
  )
  assert.equal('offers' in noPrice[1], false, 'sin precio no hay oferta')
  assert.equal(jsonLd({ name: '</script><script>alert(1)' }).includes('</script>'), false)
})

test('un atractivo es un lugar con coordenadas; un listado es una lista; cada página del listado tiene su dirección', () => {
  const place = structuredData(
    {
      ...base,
      template: 'attraction',
      components: [{ type: 'map', id: 'm', latitude: -13.5, longitude: -71.9, zoom: 12 }],
    },
    null,
    absolute,
  )
  assert.deepEqual(
    place.map(thing => thing['@type']),
    ['BreadcrumbList', 'TouristAttraction', 'Article'],
  )
  assert.deepEqual(place[1].geo, { '@type': 'GeoCoordinates', latitude: -13.5, longitude: -71.9 })

  const listing = structuredData(
    {
      ...base,
      template: 'category',
      path: '/tours/',
      url: 'https://acme.example/es/tours/?page=2',
      category: undefined,
      components: [
        {
          type: 'page-cards',
          id: 'c',
          style: 'tours',
          layout: 'grid',
          items: [{ title: 'Cusco', path: '/tours/cusco/' }],
        },
      ],
    },
    null,
    absolute,
  )
  assert.deepEqual(
    listing.map(thing => thing['@type']),
    ['BreadcrumbList', 'ItemList'],
  )
  assert.equal(listing[1].itemListElement[0].url, 'https://acme.example/es/tours/cusco/')
  assert.equal(
    listing[0].itemListElement.at(-1).item,
    'https://acme.example/es/tours/',
    'las migas no llevan el número de página',
  )
})

test('una página sin imagen propia se comparte con la de su portada o la de su primera tarjeta', () => {
  const [own, cover, card] = ['own', 'cover', 'card'].map(url => ({ url }))
  const components = [
    { type: 'hero', image: cover },
    { type: 'page-cards', items: [{}, { image: card }] },
  ]
  assert.equal(shareImage({ image: own, components }), own)
  assert.equal(shareImage({ components }), cover)
  assert.equal(shareImage({ components: components.slice(1) }), card)
  assert.equal(shareImage({ components: [{ type: 'hero' }, { type: 'page-cards', items: [{}] }] }), undefined)
})
