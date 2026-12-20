import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { setImmediate } from 'node:timers'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'
import { Upstream, UpstreamError } from '../dist/core/upstream.js'
import { GooglePlacesClient } from '../dist/modules/reviews/google.client.js'
import { fromGoogle, fromTripadvisor } from '../dist/modules/reviews/reviews.mapper.js'
import { ReviewsMemory } from '../dist/modules/reviews/reviews.repository.js'
import { ReviewsService } from '../dist/modules/reviews/reviews.service.js'
import { TripadvisorClient } from '../dist/modules/reviews/tripadvisor.client.js'

const openapi = createRequire(import.meta.url)('@platform/contracts/reviews-v1.openapi.json')
const ajv = new Ajv2020({ strict: true, formats: { uri: true, 'date-time': true } })
for (const [name, schema] of Object.entries(openapi.components.schemas))
  ajv.addSchema(schema, `#/components/schemas/${name}`)
const matchesContract = ajv.compile(openapi.components.schemas.ReviewsPage)

const reply = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new globalThis.Headers(headers),
  json: async () => {
    if (body === undefined) throw new Error('sin cuerpo')
    return body
  },
})

/** Respuestas con la forma publicada por cada fuente; ningún dato es real. */
const googlePlace = {
  id: 'ChIJprueba0000000000000000',
  displayName: { text: 'Agencia de Prueba', languageCode: 'es' },
  rating: 4.8,
  userRatingCount: 312,
  googleMapsUri: 'https://maps.google.com/?cid=1',
  googleMapsLinks: {
    placeUri: 'https://maps.google.com/?cid=1',
    reviewsUri: 'https://maps.google.com/?cid=1&reviews',
    writeAReviewUri: 'https://maps.google.com/?cid=1&write',
  },
  reviews: [
    {
      name: 'places/ChIJprueba0000000000000000/reviews/r1',
      relativePublishTimeDescription: 'hace 2 semanas',
      text: { text: 'Un viaje muy bien organizado.', languageCode: 'es' },
      originalText: { text: 'A very well organised trip.', languageCode: 'en' },
      rating: 5,
      authorAttribution: {
        displayName: 'Persona Uno',
        uri: 'https://www.google.com/maps/contrib/1',
        photoUri: 'https://lh3.googleusercontent.com/a/1',
      },
      publishTime: '2026-12-01T10:00:00Z',
      flagContentUri: 'https://www.google.com/local/review/rap/report?r=1',
      googleMapsUri: 'https://www.google.com/maps/reviews/1',
      visitDate: { year: 2026, month: 11 },
    },
    {
      name: 'places/ChIJprueba0000000000000000/reviews/r2',
      text: { text: 'Todo correcto.', languageCode: 'es' },
      originalText: { text: 'Todo correcto.', languageCode: 'es' },
      rating: 4,
      // Una dirección que no es https no debe llegar a la web.
      authorAttribution: { displayName: 'Persona Dos', uri: 'javascript:alert(1)', photoUri: 'http://inseguro.test/a' },
      googleMapsUri: 'https://www.google.com/maps/reviews/2',
    },
    { name: 'places/x/reviews/r3', rating: 5, authorAttribution: { displayName: 'Sin texto' } },
  ],
}
const terraLocation = {
  id: 123456,
  names: [
    { language: 'en', primary: true, value: 'Test Agency' },
    { language: 'es', primary: false, value: 'Agencia de Prueba' },
  ],
  traveler_ratings: { overall: { rating: 4.5, count: 87, icon_url: 'https://static.tacdn.test/4.5.svg' } },
  urls: {
    tripadvisor: {
      main: 'https://www.tripadvisor.test/Attraction_Review-d123456',
      write_review: 'https://www.tripadvisor.test/UserReview-d123456',
    },
  },
}
const terraReviews = {
  data: [
    {
      id: 900001,
      title: [{ language: 'es', primary: false, value: 'Excelente' }],
      text: [
        { language: 'en', primary: true, value: 'Great guides.' },
        { language: 'es', primary: false, value: 'Guías estupendos.' },
      ],
      rating: 5,
      rating_icon_url: { key: 'k', url: 'https://static.tacdn.test/5.svg' },
      publish_ts: '2026-11-20T08:00:00Z',
      travel_date: '2026-10-15',
      trip_type: 'COUPLES',
      url: 'https://www.tripadvisor.test/ShowUserReviews-r900001',
      user: { username: 'viajera1', geo: 'Lima, Perú', avatar_url: { url: 'https://media.tacdn.test/u1.jpg' } },
      subratings: [
        { type: 'service', type_name: 'Servicio', rating: 5, icon_url: { url: 'https://static.tacdn.test/5.svg' } },
      ],
      owner_response: {
        text: [{ language: 'es', primary: true, value: 'Gracias por viajar con nosotros.' }],
        publish_date: '2026-11-22T08:00:00Z',
      },
      photos: [{ key: 'p', original_size_url: 'https://media.tacdn.test/p.jpg' }],
    },
    {
      id: 900002,
      title: [],
      text: [{ language: 'en', primary: true, value: 'Good.' }],
      rating: 4,
      publish_ts: '2026-11-01T08:00:00Z',
      travel_date: '2026-09-01',
      trip_type: 'NONE',
      user: { username: 'traveller2' },
      subratings: [],
    },
  ],
  pagination: { page: 1, size: 5, total_elements: 2, total_pages: 1 },
}
const query = (source, extra = {}) => ({
  source,
  place: source === 'google' ? 'ChIJprueba0000000000000000' : '123456',
  language: 'es',
  count: 5,
  ...extra,
})

test('llamada externa: reintenta fallos de red y 5xx con pausa, no los 4xx, y corta la espera', async () => {
  let calls = 0
  const flaky = new Upstream({
    pauseMs: 1,
    request: async () => {
      calls++
      if (calls === 1) throw new Error('sin red')
      if (calls === 2) return reply(502)
      return reply(200, { ok: true })
    },
  })
  assert.deepEqual(await flaky.json('https://fuente.test/a', {}), { ok: true })
  assert.equal(calls, 3)

  calls = 0
  const missing = new Upstream({ pauseMs: 1, request: async () => (calls++, reply(404)) })
  await assert.rejects(missing.json('https://fuente.test/a', {}), error => error.status === 404)
  assert.equal(calls, 1, 'un 404 no se reintenta')

  calls = 0
  const slow = new Upstream({
    pauseMs: 1,
    attempts: 2,
    timeoutMs: 20,
    request: (url, init) =>
      new Promise((resolve, reject) => {
        calls++
        init.signal.addEventListener('abort', () => reject(init.signal.reason))
      }),
  })
  await assert.rejects(slow.json('https://fuente.test/a', {}), error => error.reason === 'timeout')
  assert.equal(calls, 2)

  const broken = new Upstream({ pauseMs: 1, request: async () => reply(200) })
  await assert.rejects(broken.json('https://fuente.test/a', {}), error => error.reason === 'body')
})

test('cortacircuitos: tras varios fallos deja de llamar, prueba una vez al enfriarse y respeta Retry-After', async () => {
  let now = 1_000_000
  let calls = 0
  let healthy = false
  const upstream = new Upstream({
    attempts: 1,
    failures: 3,
    coolMs: 60_000,
    now: () => now,
    request: async () => (calls++, healthy ? reply(200, {}) : reply(503)),
  })
  const call = () =>
    upstream.json('https://fuente.test/a', {}).then(
      () => 'ok',
      error => (error instanceof UpstreamError ? error.reason : 'otro'),
    )
  assert.deepEqual([await call(), await call(), await call()], ['status', 'status', 'status'])
  assert.equal(await call(), 'open')
  assert.equal(calls, 3, 'abierto: responde sin llamar')
  now += 60_001
  assert.equal(await call(), 'status', 'una llamada de prueba')
  assert.equal(await call(), 'open', 'falló: vuelve a abrirse')
  assert.equal(calls, 4)
  now += 60_001
  healthy = true
  assert.deepEqual([await call(), await call()], ['ok', 'ok'], 'la prueba salió bien: cerrado')

  // Un 4xx es una respuesta de un servicio sano: nunca abre.
  const rejecting = new Upstream({ attempts: 1, failures: 2, now: () => now, request: async () => reply(403) })
  for (let i = 0; i < 5; i++)
    await assert.rejects(rejecting.json('https://fuente.test/a', {}), error => error.status === 403)

  calls = 0
  const limited = new Upstream({
    failures: 5,
    coolMs: 60_000,
    now: () => now,
    request: async () => (calls++, reply(429, undefined, { 'retry-after': '600' })),
  })
  await assert.rejects(limited.json('https://fuente.test/a', {}), error => error.status === 429)
  assert.equal(calls, 1, 'un 429 no se reintenta')
  now += 599_000
  await assert.rejects(limited.json('https://fuente.test/a', {}), error => error.reason === 'open')
  now += 2000
  await assert.rejects(limited.json('https://fuente.test/a', {}), error => error.status === 429)
  assert.equal(calls, 2)
})

test('clientes: la clave va en una cabecera y nunca en la dirección', async () => {
  const seen = []
  const upstream = new Upstream({
    request: async (url, init) => (seen.push({ url, headers: init.headers, redirect: init.redirect }), reply(200, {})),
  })
  await new GooglePlacesClient('clave-google', upstream).place('ChIJ_a-b', 'pt')
  await new TripadvisorClient('clave-terra', upstream).location('123456', 'es')
  await new TripadvisorClient('clave-terra', upstream).reviews('123456', 'es', 7)
  assert.equal(seen[0].url, 'https://places.googleapis.com/v1/places/ChIJ_a-b?languageCode=pt')
  assert.equal(seen[0].headers['X-Goog-Api-Key'], 'clave-google')
  assert.match(seen[0].headers['X-Goog-FieldMask'], /reviews/)
  assert.equal(seen[1].url, 'https://terra.tripadvisor.com/api/locations/123456?locale=es')
  assert.equal(seen[2].url, 'https://terra.tripadvisor.com/api/locations/123456/reviews?language=es&size=7')
  assert.equal(seen[2].headers['X-API-Key'], 'clave-terra')
  assert.ok(seen.every(call => !call.url.includes('clave') && call.redirect === 'error'))
})

test('Google: atribución completa de cada reseña y solo direcciones https', () => {
  const page = fromGoogle(googlePlace, query('google'))
  assert.ok(matchesContract(page), JSON.stringify(matchesContract.errors))
  assert.deepEqual(page.place, {
    name: 'Agencia de Prueba',
    url: 'https://maps.google.com/?cid=1',
    rating: 4.8,
    count: 312,
    reviewsUrl: 'https://maps.google.com/?cid=1&reviews',
    writeUrl: 'https://maps.google.com/?cid=1&write',
  })
  assert.equal(page.order, 'relevance')
  assert.equal(page.reviews.length, 2, 'una reseña sin texto no se entrega')
  assert.deepEqual(page.reviews[0], {
    id: 'places/ChIJprueba0000000000000000/reviews/r1',
    author: {
      name: 'Persona Uno',
      url: 'https://www.google.com/maps/contrib/1',
      image: 'https://lh3.googleusercontent.com/a/1',
    },
    rating: 5,
    text: 'Un viaje muy bien organizado.',
    translated: true,
    publishedAt: '2026-12-01T10:00:00.000Z',
    relativeTime: 'hace 2 semanas',
    visited: '2026-11',
    url: 'https://www.google.com/maps/reviews/1',
    flagUrl: 'https://www.google.com/local/review/rap/report?r=1',
  })
  assert.deepEqual(page.reviews[1].author, { name: 'Persona Dos' })
  assert.equal(page.reviews[1].translated, false)
  assert.equal(fromGoogle(googlePlace, query('google', { count: 1 })).reviews.length, 1)
  assert.equal(fromGoogle({ reviews: [] }, query('google')), null, 'sin nombre ni enlace no hay recuadro')
  assert.equal(fromGoogle('<html>', query('google')), null)
})

test('Tripadvisor: todas las reseñas en su orden, con sus iconos, enlaces y la respuesta del propietario', () => {
  const page = fromTripadvisor(terraLocation, terraReviews, query('tripadvisor'))
  assert.ok(matchesContract(page), JSON.stringify(matchesContract.errors))
  assert.deepEqual(page.place, {
    name: 'Agencia de Prueba',
    url: 'https://www.tripadvisor.test/Attraction_Review-d123456',
    rating: 4.5,
    ratingImage: 'https://static.tacdn.test/4.5.svg',
    count: 87,
    reviewsUrl: 'https://www.tripadvisor.test/Attraction_Review-d123456',
    writeUrl: 'https://www.tripadvisor.test/UserReview-d123456',
  })
  assert.equal(page.order, 'recent')
  assert.deepEqual(
    page.reviews.map(review => review.id),
    ['900001', '900002'],
  )
  assert.deepEqual(page.reviews[0], {
    id: '900001',
    author: { name: 'viajera1', image: 'https://media.tacdn.test/u1.jpg', origin: 'Lima, Perú' },
    rating: 5,
    ratingImage: 'https://static.tacdn.test/5.svg',
    title: 'Excelente',
    text: 'Guías estupendos.',
    translated: true,
    publishedAt: '2026-11-20T08:00:00.000Z',
    visited: '2026-10',
    tripType: 'couples',
    url: 'https://www.tripadvisor.test/ShowUserReviews-r900001',
    subratings: [{ name: 'Servicio', rating: 5, image: 'https://static.tacdn.test/5.svg' }],
    reply: { text: 'Gracias por viajar con nosotros.', publishedAt: '2026-11-22T08:00:00.000Z' },
  })
  // Sin traducción al idioma pedido se entrega el original, sin marcarlo como traducido.
  assert.deepEqual(page.reviews[1], {
    id: '900002',
    author: { name: 'traveller2' },
    rating: 4,
    text: 'Good.',
    publishedAt: '2026-11-01T08:00:00.000Z',
    visited: '2026-09',
  })
  assert.ok(fromTripadvisor({ data: terraLocation }, terraReviews, query('tripadvisor')), 'ficha envuelta en data')
  assert.equal(fromTripadvisor({}, terraReviews, query('tripadvisor')), null)
})

test('servicio: no guarda reseñas de Google, respeta el tope diario y junta las consultas simultáneas', async () => {
  const config = env => readConfig(env).reviews
  let calls = 0
  let release
  const google = { place: () => (calls++, new Promise(resolve => (release = () => resolve(googlePlace)))) }
  const service = new ReviewsService(
    config({ GOOGLE_PLACES_API_KEY: 'k', REVIEWS_GOOGLE_PLACE_IDS: query('google').place, REVIEWS_DAILY_LIMIT: '2' }),
    google,
    null,
  )
  const together = [service.page(query('google')), service.page(query('google'))]
  await new Promise(resolve => setImmediate(resolve))
  release()
  const [first, second] = await Promise.all(together)
  assert.equal(calls, 1, 'dos peticiones iguales a la vez: una consulta')
  assert.equal(first, second)
  const again = service.page(query('google'))
  await new Promise(resolve => setImmediate(resolve))
  release()
  await again
  assert.equal(calls, 2, 'la siguiente vuelve a consultar: nada queda guardado')
  await assert.rejects(
    service.page(query('google')),
    error => error.code === 'rate_limited' && error.getStatus() === 429,
  )
  assert.equal(calls, 2, 'tope diario alcanzado: no se llama a la fuente')

  await assert.rejects(
    service.page(query('google', { place: 'ChIJotro' })),
    error => error.code === 'place_denied' && error.getStatus() === 403,
  )
  await assert.rejects(service.page(query('tripadvisor')), error => error.code === 'reviews_off')
})

test('servicio: Tripadvisor solo se guarda en memoria si se configura, y caduca', async () => {
  let now = 0
  let calls = 0
  const tripadvisor = { location: async () => (calls++, terraLocation), reviews: async () => (calls++, terraReviews) }
  const env = { TRIPADVISOR_API_KEY: 'k', REVIEWS_TRIPADVISOR_LOCATION_IDS: '123456' }
  const plain = new ReviewsService(readConfig(env).reviews, null, tripadvisor)
  await plain.page(query('tripadvisor'))
  await plain.page(query('tripadvisor'))
  assert.equal(calls, 4, 'por defecto, cada petición consulta ficha y reseñas')

  calls = 0
  const kept = new ReviewsService(
    readConfig({ ...env, REVIEWS_TRIPADVISOR_CACHE_SECONDS: '300' }).reviews,
    null,
    tripadvisor,
    new ReviewsMemory(10, () => now),
  )
  await kept.page(query('tripadvisor'))
  await kept.page(query('tripadvisor'))
  assert.equal(calls, 2)
  await kept.page(query('tripadvisor', { language: 'en' }))
  assert.equal(calls, 4, 'otro idioma es otra consulta')
  now += 300_001
  await kept.page(query('tripadvisor'))
  assert.equal(calls, 6, 'caducada')
})

test('servicio: un fallo de la fuente sale como 503 sin detalles, y un lugar que no existe como 404', async () => {
  const failing = reason => ({
    place: async () => {
      throw reason
    },
  })
  const config = readConfig({ GOOGLE_PLACES_API_KEY: 'k', REVIEWS_GOOGLE_PLACE_IDS: query('google').place }).reviews
  const warn = globalThis.console.warn
  const warnings = []
  globalThis.console.warn = message => warnings.push(message)
  try {
    for (const reason of [new UpstreamError('timeout'), new UpstreamError('open'), new UpstreamError('status', 403)])
      await assert.rejects(
        new ReviewsService(config, failing(reason), null).page(query('google')),
        error => error.code === 'temporarily_unavailable' && error.getStatus() === 503,
      )
    await assert.rejects(
      new ReviewsService(config, failing(new UpstreamError('status', 404)), null).page(query('google')),
      error => error.code === 'not_found' && error.getStatus() === 404,
    )
    await assert.rejects(
      new ReviewsService(config, { place: async () => ({ nada: true }) }, null).page(query('google')),
      error => error.code === 'temporarily_unavailable',
    )
  } finally {
    globalThis.console.warn = warn
  }
  assert.equal(warnings.length, 1, 'una clave rechazada deja aviso para quien opera')
  assert.match(warnings[0], /google rechazó la consulta \(403\)/)
})

test('configuración: una fuente sin clave o sin lugares está apagada; identificadores raros se rechazan', () => {
  assert.equal(readConfig({}).reviews.google, undefined)
  assert.equal(readConfig({ GOOGLE_PLACES_API_KEY: 'k' }).reviews.google, undefined)
  assert.equal(readConfig({ REVIEWS_GOOGLE_PLACE_IDS: 'ChIJa' }).reviews.google, undefined)
  assert.deepEqual(readConfig({ TRIPADVISOR_API_KEY: ' k ', REVIEWS_TRIPADVISOR_LOCATION_IDS: '1, 2' }).reviews, {
    google: undefined,
    tripadvisor: { key: 'k', places: ['1', '2'], url: undefined, cacheSeconds: 0 },
    dailyLimit: 200,
  })
  assert.throws(() => readConfig({ GOOGLE_PLACES_API_KEY: 'k', REVIEWS_GOOGLE_PLACE_IDS: 'a/b' }))
  assert.throws(() => readConfig({ REVIEWS_DAILY_LIMIT: '0' }))
  const fake = {
    GOOGLE_PLACES_API_KEY: 'k',
    REVIEWS_GOOGLE_PLACE_IDS: 'ChIJa',
    REVIEWS_GOOGLE_URL: 'http://fuente:9000/',
  }
  assert.equal(readConfig(fake).reviews.google.url, 'http://fuente:9000')
  assert.throws(() => readConfig({ ...fake, REVIEWS_GOOGLE_URL: 'fuente:9000' }))
})

test('GET /v1/reviews: solo desde las webs, con la forma del contrato y cerrado a buscadores', async () => {
  const realFetch = globalThis.fetch
  const outbound = []
  globalThis.fetch = async (url, init) => {
    outbound.push({ url: String(url), headers: init.headers })
    if (String(url).startsWith('https://places.googleapis.com/')) return reply(200, googlePlace)
    if (String(url).endsWith('/reviews?language=es&size=3')) return reply(200, terraReviews)
    if (String(url).startsWith('https://terra.tripadvisor.com/')) return reply(200, terraLocation)
    return reply(500)
  }
  const web = 'https://acme.example'
  const app = await createApp(
    readConfig({
      INQUIRY_ORIGINS: web,
      INQUIRY_RATE_LIMIT: '12',
      GOOGLE_PLACES_API_KEY: 'clave-google',
      REVIEWS_GOOGLE_PLACE_IDS: query('google').place,
      TRIPADVISOR_API_KEY: 'clave-terra',
      REVIEWS_TRIPADVISOR_LOCATION_IDS: '123456',
    }),
  )
  const server = app.getHttpAdapter().getInstance()
  const read = (search, origin = web) =>
    server.inject({ method: 'GET', url: `/v1/reviews?${search}`, headers: origin ? { origin } : {} })
  const google = `source=google&place=${query('google').place}&language=es`
  try {
    const robots = await server.inject({ method: 'GET', url: '/robots.txt' })
    assert.equal(robots.statusCode, 200)
    assert.equal(robots.body, 'User-agent: *\nDisallow: /\n')
    assert.match(robots.headers['content-type'], /^text\/plain/)

    for (const origin of [null, 'https://otro.example']) {
      const denied = await read(google, origin)
      assert.equal(denied.statusCode, 403)
      assert.deepEqual(denied.json(), { code: 'origin_denied' })
      assert.equal(denied.headers['access-control-allow-origin'], undefined)
    }
    assert.equal(outbound.length, 0)

    const ok = await read(google)
    assert.equal(ok.statusCode, 200)
    assert.ok(matchesContract(ok.json()), JSON.stringify(matchesContract.errors))
    assert.equal(ok.json().reviews.length, 2)
    assert.equal(ok.headers['access-control-allow-origin'], web)
    assert.equal(ok.headers['x-robots-tag'], 'noindex, nofollow')
    assert.equal(ok.headers['cache-control'], 'no-store')
    assert.equal(outbound.length, 1)
    assert.equal(outbound[0].headers['X-Goog-Api-Key'], 'clave-google')
    assert.ok(!ok.body.includes('clave-google'))

    const terra = await read('source=tripadvisor&place=123456&language=es&count=3')
    assert.equal(terra.statusCode, 200)
    assert.ok(matchesContract(terra.json()), JSON.stringify(matchesContract.errors))
    assert.equal(terra.json().source, 'tripadvisor')
    assert.equal(outbound.length, 3, 'ficha y reseñas')

    for (const bad of [
      'source=google&language=es',
      `source=otra&place=${query('google').place}&language=es`,
      `${google}&count=11`,
      `${google}&count=x`,
      `source=google&place=${query('google').place}&language=fr`,
      `${google}&extra=1`,
      'source=google&place=a/b&language=es',
    ]) {
      const invalid = await read(bad)
      assert.equal(invalid.statusCode, 400, bad)
      assert.deepEqual(invalid.json(), { code: 'invalid_request' })
    }
    const other = await read('source=google&place=ChIJotro&language=es')
    assert.equal(other.statusCode, 403)
    assert.deepEqual(other.json(), { code: 'place_denied' })
    assert.equal(outbound.length, 3, 'nada de lo rechazado llega a la fuente')

    // El límite es de 12 por minuto y visitante: tras agotarlo, ni siquiera se mira la petición.
    let limited = await read(google)
    for (let i = 0; i < 12 && limited.statusCode !== 429; i++) limited = await read(google)
    assert.equal(limited.statusCode, 429)
    assert.deepEqual(limited.json(), { code: 'rate_limited' })
    assert.equal(limited.headers['retry-after'], '60')
  } finally {
    await app.close()
    globalThis.fetch = realFetch
  }
})

test('GET /v1/reviews: sin claves responde apagado, y si la fuente cae, 503 sin filtrar nada', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => reply(401, { error: { message: 'API key not valid: clave-google' } })
  const web = 'https://acme.example'
  const warn = globalThis.console.warn
  globalThis.console.warn = () => {}
  const off = await createApp(readConfig({ INQUIRY_ORIGINS: web }))
  const on = await createApp(
    readConfig({ INQUIRY_ORIGINS: web, GOOGLE_PLACES_API_KEY: 'clave-google', REVIEWS_GOOGLE_PLACE_IDS: 'ChIJa' }),
  )
  const read = app =>
    app
      .getHttpAdapter()
      .getInstance()
      .inject({ method: 'GET', url: '/v1/reviews?source=google&place=ChIJa&language=en', headers: { origin: web } })
  try {
    const disabled = await read(off)
    assert.equal(disabled.statusCode, 503)
    assert.deepEqual(disabled.json(), { code: 'reviews_off' })
    const failed = await read(on)
    assert.equal(failed.statusCode, 503)
    assert.deepEqual(failed.json(), { code: 'temporarily_unavailable' })
    assert.ok(!failed.body.includes('clave'))
  } finally {
    globalThis.console.warn = warn
    await off.close()
    await on.close()
    globalThis.fetch = realFetch
  }
})
