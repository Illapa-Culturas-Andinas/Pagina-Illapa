import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import {
  componentKey,
  getCmsOrigin,
  readPublicPageV2,
  resolveCmsAssetUrl,
} from '../src/adapters/public-page-v2.ts'

const sampleImage = (slug = 'hero') => ({
  title: `Image ${slug}`,
  alt: `Alt ${slug}`,
  urls: {
    original: `/public/v1/image?id=${slug}&variant=original`,
    card: `/public/v1/image?id=${slug}&variant=card`,
    hero: `/public/v1/image?id=${slug}&variant=hero`,
  },
})

const validPage = (overrides = {}) => ({
  schemaVersion: 2,
  kind: 'page',
  siteId: 'illapa-es',
  pathname: '/destinos/cusco/',
  title: 'Cusco cultural',
  summary: 'Resumen editorial de Cusco.',
  seo: {
    title: 'Cusco | Illapa',
    description: 'Guía cultural de Cusco.',
    indexIntent: 'index',
  },
  breadcrumbs: [
    { pathname: '/', title: 'Inicio' },
    { pathname: '/destinos/', title: 'Destinos' },
  ],
  components: [
    { type: 'hero', heading: 'Valle Sagrado', text: 'Introducción', image: sampleImage('hero') },
    { type: 'heading', level: 2, text: 'Historia' },
    {
      type: 'rich-text',
      body: {
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              { type: 'text', text: 'Texto ', format: 1 },
              {
                type: 'link',
                pathname: '/tours/valle-sagrado/',
                children: [{ type: 'text', text: 'ver tour', format: 2 }],
              },
            ],
          },
        ],
      },
    },
    { type: 'faq', items: [{ question: '¿Altitud?', answer: '3399 m.' }] },
    { type: 'image', heading: 'Plaza', image: sampleImage('plaza') },
    { type: 'video', provider: 'youtube', videoId: 'dQw4w9WgXcQ', title: 'Video Cusco' },
    { type: 'gallery', heading: 'Galería', items: [{ image: sampleImage('gal1'), caption: 'Vista' }] },
    { type: 'list', style: 'bullet', items: ['Ropa abrigada', 'Agua'] },
    {
      type: 'links',
      items: [
        { kind: 'internal', label: 'Arequipa', target: { pathname: '/destinos/arequipa/', title: 'Arequipa' } },
        { kind: 'external', label: 'UNESCO', url: 'https://whc.unesco.org/en/list/273' },
      ],
    },
    { type: 'itinerary', stages: [{ day: 1, title: 'Llegada', description: 'Aclimatación.' }] },
    { type: 'table', caption: 'Temporadas', columns: ['Mes', 'Clima'], rows: [['Mayo', 'Seco']] },
    { type: 'cta', heading: 'Explora', label: 'Ver tours', target: { pathname: '/tours/', title: 'Tours' } },
    { type: 'related-content', heading: 'Relacionado', items: [{ pathname: '/articulos/cusco/', title: 'Artículo' }] },
  ],
  ...overrides,
})

const previousCmsBaseUrl = process.env.CMS_BASE_URL
before(() => { process.env.CMS_BASE_URL = 'http://cms.example.test:3001' })
after(() => {
  if (previousCmsBaseUrl === undefined) delete process.env.CMS_BASE_URL
  else process.env.CMS_BASE_URL = previousCmsBaseUrl
})

test('reads a valid published PublicPageV2 with no-store and AbortSignal', async (t) => {
  const expected = validPage()
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'http://cms.example.test:3001')
    assert.equal(url.pathname, '/public/v2/page')
    assert.equal(url.searchParams.get('siteId'), 'illapa-es')
    assert.equal(url.searchParams.get('pathname'), '/destinos/cusco/')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.redirect, 'error')
    assert.ok(options.signal instanceof AbortSignal)
    return Response.json(expected)
  })

  const result = await readPublicPageV2('illapa-es', '/destinos/cusco/')
  assert.equal(fetchMock.mock.callCount(), 1)
  assert.deepEqual(result, { status: 'published', page: expected })
})

test('404 returns absent', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: { code: 'NOT_FOUND', message: 'Page not found' } }, { status: 404 }))
  const result = await readPublicPageV2('illapa-es', '/no-existe/')
  assert.deepEqual(result, { status: 'absent' })
})

test('invalid DTO returns failed', async (t) => {
  const invalidPayloads = [
    () => Response.json({ ...validPage(), schemaVersion: 1 }),
    () => Response.json({ ...validPage(), components: [{ type: 'video', provider: 'youtube', videoId: 'bad/id', title: 'x' }] }),
    () => Response.json({ ...validPage(), components: [{ type: 'links', items: [{ kind: 'external', label: 'x', url: 'http://insecure.example' }] }] }),
    () => Response.json({ ...validPage(), seo: { title: 'x', description: 'y', indexIntent: 'invalid' } }),
    () => new Response(null, { status: 204 }),
    () => new Response('not-json', { status: 200, headers: { 'content-type': 'application/json' } }),
  ]

  for (const buildResponse of invalidPayloads) {
    t.mock.method(globalThis, 'fetch', async () => buildResponse())
    const result = await readPublicPageV2('illapa-es', '/destinos/cusco/')
    assert.deepEqual(result, { status: 'failed' })
  }
})

test('mismatched siteId or pathname fails closed for market isolation', async (t) => {
  for (const wrong of [
    validPage({ siteId: 'illapa-en' }),
    validPage({ pathname: '/destinos/lima/' }),
  ]) {
    t.mock.method(globalThis, 'fetch', async () => Response.json(wrong))
    const result = await readPublicPageV2('illapa-es', '/destinos/cusco/')
    assert.deepEqual(result, { status: 'failed' })
  }
})

test('503 or other HTTP error returns failed without leaking error body', async (t) => {
  const sentinel = 'private-db-error-sentinel'
  for (const status of [400, 500, 503]) {
    t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ error: { code: 'INTERNAL', message: sentinel } }, { status }))
    const result = await readPublicPageV2('illapa-es', '/destinos/cusco/')
    assert.deepEqual(result, { status: 'failed' })
    assert.ok(!JSON.stringify(result).includes(sentinel))
  }
})

test('timeout or network rejection returns failed', async (t) => {
  for (const err of [
    new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
    new Error('connect ECONNREFUSED private-host'),
  ]) {
    t.mock.method(globalThis, 'fetch', async () => { throw err })
    const result = await readPublicPageV2('illapa-es', '/destinos/cusco/')
    assert.deepEqual(result, { status: 'failed' })
  }
})

test('CMS_BASE_URL with credentials or invalid scheme never reaches fetch', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('fetch should not be called')
  })

  for (const badOrigin of ['', 'ftp://cms.example.test', 'http://user:secret@cms.example.test:3001']) {
    process.env.CMS_BASE_URL = badOrigin
    assert.deepEqual(await readPublicPageV2('illapa-es', '/destinos/cusco/'), { status: 'failed' })
    assert.equal(getCmsOrigin(), null)
    assert.equal(resolveCmsAssetUrl('/public/v1/image?id=1'), null)
  }

  process.env.CMS_BASE_URL = 'http://cms.example.test:3001'
  assert.equal(fetchMock.mock.callCount(), 0)
  assert.equal(getCmsOrigin(), 'http://cms.example.test:3001')
  assert.equal(
    resolveCmsAssetUrl('/public/v1/image?id=1&variant=card', getCmsOrigin()),
    'http://cms.example.test:3001/public/v1/image?id=1&variant=card',
  )
  assert.equal(resolveCmsAssetUrl('//evil.example/a.png', getCmsOrigin()), null)
  // Only the governed image route on the configured origin; ambiguous forms are discarded.
  for (const ambiguous of ['/\\evil.example/a.png', '/admin/collections/users', '/public/v1/content?siteId=x', '/public/v1/image/../../admin', '/%2F%2Fevil.example/a.png']) {
    assert.equal(resolveCmsAssetUrl(ambiguous, getCmsOrigin()), null, ambiguous)
  }
})

test('TER-46/47: effective order and composition traceability pass through unchanged', async (t) => {
  const slotId = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed'
  const expected = validPage({
    components: [
      { type: 'faq', items: [{ question: 'Q?', answer: 'A' }], instance: { id: '9c858901-8a57-4791-81fe-4c455b099bc9', origin: 'template', slotId } },
      { type: 'list', style: 'bullet', items: ['Local'], instance: { id: 'b1c2d3e4-1111-4222-8333-944445555666', origin: 'local' } },
    ],
    composition: { page: { id: '42', version: '317' }, template: { id: '7', version: 3, mode: 'flexible' } },
  })
  t.mock.method(globalThis, 'fetch', async () => Response.json(expected))
  const result = await readPublicPageV2('illapa-es', '/destinos/cusco/')
  assert.deepEqual(result, { status: 'published', page: expected })
  assert.deepEqual(result.page.components.map(component => component.type), ['faq', 'list'], 'the CMS order is kept')
  assert.deepEqual(result.page.components.map(componentKey), ['template:9c858901-8a57-4791-81fe-4c455b099bc9:0', 'local:b1c2d3e4-1111-4222-8333-944445555666:1'])
  assert.equal(componentKey({}, 0), 'page:0')
})

test('TER-46/47: malformed composition fails closed', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(validPage({ components: [{ type: 'list', style: 'bullet', items: ['x'], instance: { id: 'x', origin: 'template' } }] })))
  assert.deepEqual(await readPublicPageV2('illapa-es', '/destinos/cusco/'), { status: 'failed' })
})
