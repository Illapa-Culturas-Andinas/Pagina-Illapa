// Reglas puras del CMS: composición por plantilla, rutas, vista previa, permisos y proyección pública.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { componentTypes } from '@platform/contracts/content'
import { verifyBody } from '@platform/kernel/token'
import {
  nameAddresses,
  openStored,
  publishAddresses,
  removeStored,
  replaceStored,
  storeUpload,
} from '../src/collections/media/hooks.ts'
import { publishedImage } from '../src/shared/imageStore.ts'
import { urlNames } from '../src/shared/images.ts'
import { fitIn, idealSize, imageSlots } from '../src/shared/imageSlots.ts'
import edge from '../../../infrastructure/cloudflare/imagenes.js'
import { activeSite, cookieSite } from '../src/shared/activeSite.ts'
import { adminOnly, idOf, inMySites } from '../src/shared/access.ts'
import { arrange, slotsOf } from '../src/collections/pages/composition.ts'
import {
  categoryPath,
  normalizePath,
  pageNumber,
  pagePath,
  redirectSource,
  redirectTarget,
  slugFrom,
  slugify,
} from '../src/shared/paths.ts'
import { parseRedirects, resolveRedirects } from '../src/collections/redirects/import.ts'
import { contentEvents } from '../src/shared/platformEvents.ts'
import { previewToken, validPreviewToken } from '../src/collections/pages/previewToken.ts'
import { closest } from '../src/public/related.ts'
import { projectComponents } from '../src/catalog/index.ts'
import { errors } from '../src/shared/errors.ts'
import { say } from '../src/shared/i18n.ts'
import {
  base32Decode,
  base32Encode,
  generateSecret,
  otpauthUri,
  seal,
  totp,
  unseal,
  verifyTotp,
} from '../src/shared/totp.ts'
import { attemptRules, clientKey, isPlatformReader, limitAttempts, withinLimit } from '../src/shared/rateLimit.ts'
import { parseVideo } from '../src/catalog/video.ts'
import { categoryPage, page as projectPage } from '../src/public/page.ts'
import { site as projectSite } from '../src/public/site.ts'

const project = { components: projectComponents, video: parseVideo, page: projectPage, categoryPage, site: projectSite }
import { lexical, richText, safeUrl } from '../src/catalog/shared/richText.ts'

const site = { locale: 'es', url: 'https://acme.example/es/' }
const slots = [
  { id: 'a', component: 'hero' },
  { id: 'b', component: 'faq' },
  { id: 'c', component: 'itinerary' },
]

test('una página sigue el orden de su plantilla y conserva sus propios datos', () => {
  const blocks = [
    { blockType: 'faq', slotId: 'b', items: [1, 2, 3, 4, 5] },
    { blockType: 'hero', slotId: 'a', heading: 'Tour A' },
  ]
  const arranged = arrange(blocks, slots)
  assert.deepEqual(
    arranged.map(block => block.blockType),
    ['hero', 'faq', 'itinerary'],
  )
  assert.equal(arranged[1].items.length, 5, 'los datos de la página no se tocan')
  assert.deepEqual(arranged[2], { blockType: 'itinerary', slotId: 'c' }, 'una ranura nueva llega vacía')
})

test('reordenar la plantilla reordena todas sus páginas sin perder contenido', () => {
  const pageA = [
    { blockType: 'hero', slotId: 'a', heading: 'A' },
    { blockType: 'faq', slotId: 'b', items: [1, 2, 3, 4, 5] },
  ]
  const pageB = [
    { blockType: 'hero', slotId: 'a', heading: 'B' },
    { blockType: 'faq', slotId: 'b', items: [1, 2, 3, 4, 5, 6, 7] },
  ]
  const reordered = [slots[1], slots[0]]
  for (const [page, questions] of [
    [pageA, 5],
    [pageB, 7],
  ]) {
    const arranged = arrange(page, reordered)
    assert.deepEqual(
      arranged.map(block => block.blockType),
      ['faq', 'hero'],
    )
    assert.equal(arranged[0].items.length, questions, 'cada página mantiene su número de preguntas')
  }
})

test('quitar o cambiar una ranura no arrastra datos de otro componente; sin plantilla la página es libre', () => {
  const blocks = [
    { blockType: 'hero', slotId: 'a', heading: 'x' },
    { blockType: 'gallery', slotId: 'zz' },
  ]
  assert.deepEqual(arrange(blocks, [{ id: 'a', component: 'cta' }]), [{ blockType: 'cta', slotId: 'a' }])
  assert.deepEqual(arrange(blocks, null), blocks)
  assert.deepEqual(arrange(null, null), [])
  assert.deepEqual(slotsOf({ slots: [{ id: 'a', component: 'hero' }, { component: 'sin-id' }] }), [
    { id: 'a', component: 'hero' },
  ])
  assert.equal(slotsOf(null), null)
})

test('un slug escrito se respeta entero; el que sale del título se acorta', () => {
  const long = 'como-llegar-a-machu-picchu-desde-cusco-en-tren-en-bus-o-caminando-guia-completa-para-viajeros-2025'
  assert.equal(slugFrom(long, 'Otro título'), long)
  assert.equal(slugFrom('', 'Cusco 7 días'), 'cusco-7-dias')
  assert.equal(slugFrom(null, null), '')
  const fromTitle = slugFrom(undefined, `${'a'.repeat(79)} resto del título`)
  assert.equal(fromTitle, 'a'.repeat(79), 'sin guion al final')
  assert.equal(slugFrom(fromTitle, 'x'), fromTitle, 'guardar de nuevo no cambia la ruta')
  assert.equal(slugFrom('a'.repeat(300), '').length, 200)
})

test('las rutas se derivan de la categoría y el slug', () => {
  assert.equal(slugify('Cusco 7 días: Machu Picchu & Valle Sagrado'), 'cusco-7-dias-machu-picchu-valle-sagrado')
  assert.equal(pagePath({ home: true, slug: 'x' }, '/tours/'), '/')
  assert.equal(pagePath({ slug: 'cusco-7-dias' }, '/tours/culturales/'), '/tours/culturales/cusco-7-dias/')
  assert.equal(pagePath({ slug: 'contacto' }, null), '/contacto/')
  assert.equal(categoryPath('culturales', '/tours/'), '/tours/culturales/')
  assert.equal(categoryPath('tours', null), '/tours/')
  assert.equal(normalizePath('tours/culturales'), '/tours/culturales/')
  assert.equal(normalizePath('/'), '/')
  for (const bad of ['/../etc/', '/a//b/%2e%2e/', '/Tours/', '/a b/', '/a\\b/'])
    assert.equal(normalizePath(bad) === null || !normalizePath(bad).includes('..'), true)
  assert.equal(normalizePath('/../x/'), null)
})

test('el enlace de vista previa solo vale para su página y caduca', () => {
  const now = Date.UTC(2026, 11, 13)
  const token = previewToken('secreto', 6, now)
  assert.equal(validPreviewToken('secreto', 6, token, now), true)
  assert.equal(validPreviewToken('secreto', 7, token, now), false, 'otra página')
  assert.equal(validPreviewToken('otro', 6, token, now), false, 'otro secreto')
  assert.equal(validPreviewToken('secreto', 6, token, now + 3 * 60 * 60 * 1000), false, 'caducado')
  assert.equal(validPreviewToken('secreto', 6, token.slice(0, -2) + 'xx', now), false, 'alterado')
  for (const bad of [undefined, '', 'a.b.c', '9999999999'])
    assert.equal(validPreviewToken('secreto', 6, bad, now), false)
})

test('el enlace de vista previa no cambia mientras se edita', () => {
  // El panel recalcula el enlace en cada autoguardado: si cambiara, el marco se recargaría entero.
  const start = Date.UTC(2026, 11, 13, 10, 5)
  const token = previewToken('secreto', 6, start)
  assert.equal(previewToken('secreto', 6, start + 40 * 60 * 1000), token, 'misma hora')
  const expires = Number(token.split('.')[0]) * 1000
  assert.ok(expires - start >= 60 * 60 * 1000, 'dura al menos una hora')
  assert.ok(expires - start <= 2 * 60 * 60 * 1000, 'y como mucho dos')
})

test('el administrador lo ve todo; el jefe de área y el editor, solo sus sitios', () => {
  const admin = { req: { user: { id: 1, role: 'admin' } } },
    editor = { req: { user: { id: 2, role: 'editor', sites: [3, { id: 4 }] } } },
    anonymous = { req: { user: null } }
  assert.equal(adminOnly(admin), true)
  assert.equal(adminOnly(editor), false)
  assert.equal(adminOnly({ req: { user: { id: 3, role: 'lead', area: 1 } } }), false)
  assert.equal(adminOnly(anonymous), false)
  assert.equal(inMySites(admin), true)
  assert.deepEqual(inMySites(editor), { site: { in: [3, 4] } })
  assert.deepEqual(inMySites({ req: { user: { id: 3, role: 'lead', area: 1, sites: [3] } } }), { site: { in: [3] } })
  assert.equal(inMySites(anonymous), false)
  assert.equal(idOf({ id: 7 }), 7)
  assert.equal(idOf(7), 7)
  assert.equal(idOf(null), null)
})

test('el sitio activo estrecha, nunca amplía', () => {
  const request = (user, cookie) => ({ user, headers: new Headers(cookie ? { cookie } : {}) })
  assert.equal(cookieSite('a=1; cms-site=42; b=2'), 42)
  assert.equal(cookieSite('cms-site=abc'), null)
  assert.equal(activeSite(request({ role: 'admin' }, 'cms-site=9')), 9)
  assert.equal(activeSite(request({ role: 'admin' })), null, 'el administrador puede ver todos')
  assert.equal(activeSite(request({ role: 'editor', sites: [3, 4] }, 'cms-site=4')), 4)
  assert.equal(activeSite(request({ role: 'editor', sites: [3, 4] }, 'cms-site=9')), 3, 'un sitio ajeno se ignora')
  assert.equal(activeSite(request(null, 'cms-site=4')), null)
})

test('la proyección pública solo entrega componentes visibles, con contenido y del contrato', () => {
  const media = {
    url: '/api/media/file/a.jpg',
    alt: 'Moray',
    altTranslations: { es: 'Andenes de Moray', pt: '  ' },
    width: 2000,
    height: 900,
    sizes: { card: { url: '/api/media/file/a-720.webp', width: 720, height: 341 }, large: { url: null } },
  }
  const related = {
    title: 'Salkantay',
    path: '/tours/salkantay/',
    _status: 'published',
    image: media,
    components: [{ blockType: 'tour-facts', days: 4, priceFrom: 530, currency: 'USD' }],
  }
  const doc = {
    id: 6,
    title: 'Cusco 7 días',
    path: '/tours/cusco/',
    template: { key: 'tour' },
    excerpt: 'Resumen',
    image: media,
    seo: {},
    category: { title: 'Tours', path: '/tours/' },
    passwordHash: 'no debe salir',
    components: [
      {
        id: '1',
        blockType: 'hero',
        heading: 'Cusco',
        image: media,
        buttons: [
          { label: 'Ir', url: 'javascript:alert(1)' },
          { label: 'Ver', url: '/tours/' },
        ],
      },
      { id: '2', blockType: 'faq', hidden: true, items: [{ question: 'q', answer: 'a' }] },
      { id: '3', blockType: 'faq', items: [] },
      { id: '4', blockType: 'desconocido' },
      {
        id: '5',
        blockType: 'page-cards',
        style: 'tours',
        pages: [related, { ...related, path: '/x/', _status: 'draft' }, 9],
      },
      { id: '6', blockType: 'rich-text', body: lexical('Hola', { heading: 'Título' }, { list: ['a', 'b'] }) },
    ],
  }
  const page = project.page(doc, site, [
    { path: '/tours/cusco-7-days/', site: { locale: 'en', url: 'https://acme.example' } },
    { path: '/x/', site: 5 },
  ])
  assert.deepEqual(
    page.components.map(component => component.type),
    ['hero', 'page-cards', 'rich-text'],
  )
  assert.deepEqual(
    page.components[0].buttons,
    [{ label: 'Ver', url: '/tours/' }],
    'los enlaces no seguros se descartan',
  )
  assert.equal(page.components[1].items.length, 1, 'las páginas relacionadas sin publicar no se muestran')
  assert.deepEqual(page.components[1].items[0].facts.days, 4)
  assert.equal(page.components[1].items[0].image.url, '/api/media/file/a-720.webp')
  assert.equal(page.image.url, '/api/media/file/a.jpg', 'sin variante grande se usa el original')
  assert.equal(page.image.alt, 'Andenes de Moray', 'texto alternativo del idioma del sitio')
  assert.equal(
    project.page(doc, { locale: 'pt', url: 'https://acme.example/pt' }).image.alt,
    'Moray',
    'sin traducción, el general',
  )
  const external = project.page(
    { ...doc, image: { ...media, sourceUrl: 'https://illapa.com/wp-content/uploads/a.jpg' } },
    site,
  )
  assert.equal(external.image.url, 'https://illapa.com/wp-content/uploads/a.jpg', 'con dirección de origen, esa')
  assert.equal(external.image.width, 2000)
  assert.equal(
    project.page({ ...doc, image: { ...media, sourceUrl: 'http://illapa.com/a.jpg' } }, site).image.url,
    '/api/media/file/a.jpg',
    'una dirección sin https se ignora',
  )
  assert.equal(page.url, 'https://acme.example/es/tours/cusco/')
  assert.deepEqual(
    page.alternates,
    [{ locale: 'en', url: 'https://acme.example/tours/cusco-7-days/' }],
    'solo traducciones con su sitio leído',
  )
  assert.equal(page.template, 'tour')
  assert.equal(page.seo.title, 'Cusco 7 días')
  assert.equal(page.seo.description, 'Resumen')
  assert.equal(JSON.stringify(page).includes('no debe salir'), false)
  assert.equal(project.page(doc, site, [], true).components[1].items.length, 2, 'la vista previa sí enlaza borradores')
  for (const type of componentTypes) assert.doesNotThrow(() => project.components([{ blockType: type }], site), type)
  assert.deepEqual(
    project.components(
      [
        { blockType: 'faq' },
        { blockType: 'itinerary' },
        { blockType: 'gallery' },
        { blockType: 'testimonials' },
        { blockType: 'pricing' },
        { blockType: 'map' },
        { blockType: 'video', url: 'https://evil.example/v' },
        { blockType: 'table', columns: [{ text: 'a' }] },
        { blockType: 'data-list', items: [{ label: 'sin valor' }] },
      ],
      site,
    ),
    [],
    'un componente vacío no se publica',
  )
})

test('texto enriquecido: solo nodos y enlaces seguros', () => {
  const tree = {
    root: {
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'text', text: 'Hola ', format: 1 },
            { type: 'link', fields: { url: 'javascript:x' }, children: [{ type: 'text', text: 'malo' }] },
            {
              type: 'link',
              fields: { url: 'https://illapa.com', newTab: true },
              children: [{ type: 'text', text: 'bueno' }],
            },
          ],
        },
        { type: 'heading', tag: 'h1', children: [{ type: 'text', text: 'T' }] },
        { type: 'upload', value: 1 },
        { type: 'paragraph', children: [] },
      ],
    },
  }
  const nodes = richText(tree)
  assert.deepEqual(
    nodes.map(node => node.type),
    ['paragraph', 'heading'],
  )
  assert.equal(nodes[1].level, 2, 'el h1 es de la página')
  assert.deepEqual(
    nodes[0].children.map(child => child.type),
    ['text', 'text', 'link'],
  )
  assert.equal(nodes[0].children[0].bold, true)
  assert.deepEqual(richText(null), [])
  assert.equal(safeUrl('//evil.example'), null)
  assert.equal(safeUrl('/tours/'), '/tours/')
  assert.equal(safeUrl('mailto:a@b.c'), 'mailto:a@b.c')
})

test('sitio público y listado de categoría', () => {
  const market = { locale: 'es', url: 'https://acme.example/es/' }
  const site = project.site({
    siteId: 'illapa-es',
    name: 'Illapa · Español',
    locale: 'es',
    menu: [
      { label: 'Tours', url: '/tours/', children: [{ label: 'x', url: 'ftp://no' }] },
      { label: '', url: '/' },
    ],
    footerColumns: [{ title: 'A', links: [{ label: 'Blog', url: '/blog/' }] }],
    social: [
      { network: 'facebook', url: 'https://facebook.com/x' },
      { network: 'x', url: 'nope' },
    ],
    email: 'a@b.c',
    secret: 'no',
  })
  assert.deepEqual(JSON.parse(JSON.stringify(site.menu)), [{ label: 'Tours', url: '/tours/', children: [] }])
  assert.equal(site.social.length, 1)
  assert.equal('secret' in site, false)
  const others = project.site(
    { siteId: 'illapa-es', name: 'ES', locale: 'es', url: 'https://es.example', legalName: 'Empresa SA' },
    [
      { siteId: 'illapa-en', name: 'EN', locale: 'en', url: 'https://en.example' },
      { siteId: 'illapa-es', name: 'ES', locale: 'es', url: 'https://es.example' },
      { siteId: 'sin-url', name: 'x', locale: 'pt' },
    ],
  )
  assert.deepEqual(
    others.markets.map(market => market.url),
    ['https://en.example', 'https://es.example'],
    'cada sitio conoce a los demás mercados con dirección',
  )
  assert.equal(others.legalName, 'Empresa SA')
  const listing = project.categoryPage(
    { title: 'Blog', path: '/blog/' },
    [{ title: 'Post', path: '/blog/post/', components: [] }],
    market,
  )
  assert.equal(listing.components[0].style, 'posts')
  assert.equal(listing.template, 'category')
  assert.equal(listing.url, 'https://acme.example/es/blog/')
  assert.deepEqual(project.categoryPage({ title: 'Vacía', path: '/v/' }, [], market).components, [])
  const covered = project.categoryPage(
    { title: 'Tours', path: '/tours/', description: 'Intro', image: { url: '/m/t.webp', alt: 'Tours' } },
    [],
    market,
  )
  assert.deepEqual(
    covered.components.map(component => component.type),
    ['hero'],
    'una categoría con portada abre con ella',
  )
  assert.equal(covered.components[0].text, 'Intro')
  const titled = project.categoryPage(
    { title: 'Cusco', heading: 'Tours en Cusco', path: '/c/', image: { url: '/m/t.webp', alt: '' } },
    [],
    market,
  )
  assert.deepEqual([titled.title, titled.seo.title, titled.components[0].heading], Array(3).fill('Tours en Cusco'))
})

test('componentes nuevos: vídeo solo de YouTube o Vimeo, tabla cuadrada, precios y testimonios', () => {
  assert.deepEqual(project.video('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), {
    provider: 'youtube',
    videoId: 'dQw4w9WgXcQ',
  })
  assert.deepEqual(project.video('https://youtu.be/dQw4w9WgXcQ?t=3'), { provider: 'youtube', videoId: 'dQw4w9WgXcQ' })
  assert.deepEqual(project.video('https://vimeo.com/123456789'), { provider: 'vimeo', videoId: '123456789' })
  for (const bad of [
    'http://youtu.be/dQw4w9WgXcQ',
    'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    '<iframe>',
    'javascript:alert(1)',
    '',
    null,
  ])
    assert.equal(project.video(bad), null, String(bad))
  const [table, pricing, testimonials, map] = project.components(
    [
      {
        blockType: 'table',
        columns: [{ text: 'A' }, { text: 'B' }],
        rows: [{ cells: 'uno\ndos\nsobra' }, { cells: 'solo' }, { cells: '  ' }],
      },
      { blockType: 'pricing', rows: [{ label: '2 personas', price: 900 }, { label: 'sin precio' }] },
      { blockType: 'testimonials', items: [{ quote: 'Bien', author: 'Ana', rating: 9 }, { quote: 'sin autor' }] },
      { blockType: 'map', latitude: -13.53, longitude: -71.96 },
    ],
    site,
  )
  assert.deepEqual(
    table.rows,
    [
      ['uno', 'dos'],
      ['solo', ''],
    ],
    'una celda por columna',
  )
  assert.deepEqual(pricing.rows, [{ label: '2 personas', price: 900, note: undefined }])
  assert.equal(pricing.currency, 'USD')
  assert.equal(testimonials.items.length, 1)
  assert.equal(testimonials.items[0].rating, 5)
  assert.equal(map.zoom, 11)
})

test('campañas: nombre obligatorio, fecha al día, valoración y precio acotados', () => {
  const [campaigns, ...rest] = project.components(
    [
      {
        blockType: 'campaigns',
        heading: 'Campañas activas',
        items: [
          {
            name: 'Valle Sagrado',
            days: 5,
            nights: 4,
            departure: '2027-03-15T12:00:00.000Z',
            price: 890,
            rating: 7,
            included: [{ text: 'Hoteles' }, { text: ' ' }],
            primary: { label: 'Reservar', url: 'https://wa.me/51900000000' },
            secondary: { label: 'Ver', url: 'javascript:alert(1)' },
          },
          { name: ' ', price: 100 },
          { name: 'Sin datos', price: 0, rating: 0.4 },
        ],
      },
      { blockType: 'campaigns', heading: 'Vacía', items: [] },
    ],
    site,
  )
  assert.equal(campaigns.type, 'campaigns')
  assert.equal(campaigns.items.length, 2)
  const [first, second] = campaigns.items
  assert.equal(first.departure, '2027-03-15')
  assert.equal(first.rating, 5)
  assert.equal(first.currency, 'USD')
  assert.deepEqual(first.included, ['Hoteles'])
  assert.equal(first.primary?.url, 'https://wa.me/51900000000')
  assert.equal(first.secondary, undefined, 'un enlace inseguro no sale del CMS')
  assert.equal(second.price, undefined, 'un precio de 0 no se muestra')
  assert.equal(second.rating, 1)
  assert.equal(rest.length, 0, 'unas campañas vacías no se publican')
})

test('equipo: cada persona con su nombre; el cargo y la foto son opcionales', () => {
  const [team, ...rest] = project.components(
    [
      {
        blockType: 'team',
        heading: 'Nuestro equipo',
        items: [{ name: 'Ada Ejemplo', role: 'Gerente' }, { name: ' ', role: 'Sin nombre' }, { name: 'Sin Cargo' }],
      },
      { blockType: 'team', heading: 'Vacío', items: [] },
    ],
    site,
  )
  assert.equal(team.type, 'team')
  assert.deepEqual(
    team.items.map(person => [person.name, person.role]),
    [
      ['Ada Ejemplo', 'Gerente'],
      ['Sin Cargo', undefined],
    ],
  )
  assert.equal(rest.length, 0, 'un equipo sin personas no se publica')
})

test('reseñas: solo sale la configuración (fuente, lugar y cuántas), y solo con un identificador válido', () => {
  const components = project.components(
    [
      { blockType: 'reviews', heading: 'Opiniones', source: 'google', place: ' ChIJprueba0000000000000000 ', count: 3 },
      { blockType: 'reviews', source: 'tripadvisor', place: '123456', count: 50 },
      { blockType: 'reviews', source: 'tripadvisor', place: 'ChIJprueba0000000000000000' },
      { blockType: 'reviews', source: 'google', place: 'https://maps.google.com/?cid=1' },
      { blockType: 'reviews', source: 'google' },
    ],
    site,
  )
  assert.deepEqual(
    components.map(component => ({ ...component, id: undefined })),
    [
      {
        id: undefined,
        type: 'reviews',
        kicker: undefined,
        heading: 'Opiniones',
        text: undefined,
        source: 'google',
        place: 'ChIJprueba0000000000000000',
        count: 3,
      },
      {
        id: undefined,
        type: 'reviews',
        kicker: undefined,
        heading: undefined,
        text: undefined,
        source: 'tripadvisor',
        place: '123456',
        count: 10,
      },
    ],
    'sin lugar, o con un identificador que no es de esa fuente, no se publica',
  )
})

test('título en dos líneas, iconos del catálogo y presentación por defecto', () => {
  const context = { locale: 'es' }
  const [stats, features, cards] = project.components(
    [
      {
        blockType: 'stats',
        kicker: ' Viaje con ',
        heading: 'Nosotros',
        items: [
          { value: '+50', label: 'Viajeros', icon: 'travelers' },
          { value: '+10', label: 'Rutas', icon: '<script>' },
        ],
      },
      { blockType: 'features', items: [{ title: 'Calidad' }] },
      {
        blockType: 'page-cards',
        pages: [{ title: 'Tour', path: '/t/', _status: 'published', components: [] }],
        badge: ' Top ',
      },
    ],
    context,
  )
  assert.equal(stats.kicker, 'Viaje con')
  assert.deepEqual(
    stats.items.map(item => item.icon),
    ['travelers', undefined],
    'un icono que no es del catálogo no sale',
  )
  assert.equal(features.style, 'overlay')
  assert.deepEqual([cards.layout, cards.style, cards.badge], ['grid', 'tours', 'Top'])
})

test('cabecera del sitio: enlaces secundarios y botón, solo con destino seguro', () => {
  const site = project.site({
    siteId: 'acme-es',
    name: 'Acme',
    locale: 'es',
    url: 'https://acme.example',
    secondaryMenu: [
      { label: 'Blog', url: '/blog/' },
      { label: 'Malo', url: 'javascript:alert(1)' },
    ],
    headerButton: { label: 'Reservar', url: 'https://wa.me/1' },
  })
  assert.deepEqual(site.secondaryMenu, [{ label: 'Blog', url: '/blog/' }])
  assert.deepEqual(site.headerButton, { label: 'Reservar', url: 'https://wa.me/1' })
  assert.equal(project.site({ siteId: 'a', name: 'A', locale: 'es', url: 'https://a.example' }).headerButton, undefined)
})

test('límite de peticiones: por origen y por minuto', () => {
  const now = 1_000_000
  for (let index = 0; index < 3; index++) assert.equal(withinLimit('1.1.1.1', 3, now), true)
  assert.equal(withinLimit('1.1.1.1', 3, now + 1000), false, 'la cuarta del mismo origen se rechaza')
  assert.equal(withinLimit('2.2.2.2', 3, now + 1000), true, 'otro origen tiene su propio cupo')
  assert.equal(withinLimit('1.1.1.1', 3, now + 61_000), true, 'pasado el minuto, vuelve a entrar')
  // De la lista X-Forwarded-For cuenta la IP que añadió el proxy de confianza, no la que escribe el cliente.
  const chain = new Headers({ 'x-forwarded-for': '6.6.6.6, 9.9.9.9, 10.0.0.1' })
  assert.equal(clientKey(chain, 1), '10.0.0.1')
  assert.equal(clientKey(chain, 2), '9.9.9.9')
  assert.equal(clientKey(chain, 0), '10.0.0.1', 'sin proxy, la que pone el propio servidor')
  assert.equal(clientKey(new Headers(), 1), 'direct')
  // Las webs de la plataforma se identifican con su secreto y no cuentan como visitante.
  const secret = 'w'.repeat(40)
  const reader = value => isPlatformReader(new Headers(value ? { 'x-platform-reader': value } : {}), secret)
  assert.deepEqual([reader(secret), reader('w'.repeat(39)), reader(''), reader(undefined)], [true, false, false, false])
  assert.equal(
    isPlatformReader(new Headers({ 'x-platform-reader': 'corto' }), 'corto'),
    false,
    'un secreto corto no vale',
  )
  assert.equal(isPlatformReader(new Headers({ 'x-platform-reader': '' }), ''), false, 'sin secreto, nadie es la web')
})

test('intentos de acceso: tope por visitante compartido en la base, con la IP hecha huella', async () => {
  const counts = new Map()
  const keys = []
  const pool = {
    query: async (text, values) => {
      if (text.startsWith('DELETE')) return { rows: [], rowCount: 0 }
      keys.push(values)
      counts.set(values[0], (counts.get(values[0]) ?? 0) + 1)
      return { rows: [{ count: counts.get(values[0]) }] }
    },
  }
  const req = (ip, payloadAPI = 'REST') => ({
    payloadAPI,
    headers: new Headers({ 'x-forwarded-for': ip }),
    i18n: { language: 'en' },
    payload: { secret: 'secreto-del-cms', db: { pool }, logger: { warn() {} } },
  })
  const args = { data: {} }
  const forgot = ip => limitAttempts({ args, operation: 'forgotPassword', req: req(ip) })
  for (let index = 0; index < attemptRules.forgotPassword.limit; index++) assert.equal(await forgot('7.7.7.7'), args)
  await assert.rejects(forgot('7.7.7.7'), error => error.status === 429 && /Too many attempts/.test(error.message))
  assert.equal(await forgot('8.8.8.8'), args, 'otro visitante tiene su propio cupo')
  assert.equal(await limitAttempts({ args, operation: 'login', req: req('7.7.7.7') }), args, 'cada operación, su cupo')
  assert.equal(await limitAttempts({ args, operation: 'read', req: req('7.7.7.7') }), args, 'leer no se limita')
  const before = keys.length
  await limitAttempts({ args, operation: 'login', req: req('7.7.7.7', 'local') })
  assert.equal(keys.length, before, 'el propio servidor no cuenta')
  assert.ok(
    keys.every(([key]) => /^(forgotPassword|login):[0-9a-f]{64}$/.test(key)),
    'la clave no lleva la IP',
  )
  assert.deepEqual(keys[0][1], 60 * 60_000)
  assert.equal(attemptRules.login.limit, 20)
})

test('los errores del servidor se dan en el idioma del panel', () => {
  assert.equal(say({ i18n: { language: 'en' } }, errors.signIn), 'Sign in first.')
  assert.equal(
    say({ i18n: { language: 'pt' } }, errors.principalProtected),
    'O administrador principal não pode ser excluído.',
  )
  assert.equal(say(undefined, errors.signIn), 'Inicie sesión.', 'sin idioma, español')
  assert.match(say({ i18n: { language: 'en' } }, errors.passwordLength(12)), /12 characters/)
})

test('verificación en dos pasos: códigos TOTP del estándar, con tolerancia de un periodo', () => {
  // Vectores de la RFC 6238 (clave ASCII «12345678901234567890», SHA-1), a 6 dígitos.
  const secret = base32Encode(Buffer.from('12345678901234567890'))
  assert.equal(base32Decode(secret).toString(), '12345678901234567890')
  assert.equal(totp(secret, 59_000), '287082')
  assert.equal(totp(secret, 1111111109_000), '081804')
  assert.equal(totp(secret, 1234567890_000), '005924')

  const now = 1_700_000_000_000
  assert.equal(verifyTotp(secret, totp(secret, now), now), true)
  assert.equal(verifyTotp(secret, totp(secret, now - 30_000), now), true, 'el código anterior aún vale')
  assert.equal(verifyTotp(secret, totp(secret, now - 90_000), now), false, 'uno viejo ya no')
  for (const bad of ['', '12345', 'abcdef', '1234567', undefined, 123456])
    assert.equal(verifyTotp(secret, bad, now), false)

  assert.match(generateSecret(), /^[A-Z2-7]{32}$/)
  assert.notEqual(generateSecret(), generateSecret())
  assert.match(
    otpauthUri(secret, 'ana@example.test', 'Acme CMS'),
    /^otpauth:\/\/totp\/Acme%20CMS%3Aana%40example\.test\?secret=/,
  )
})

test('la clave de dos pasos se guarda cifrada y solo se abre con el secreto del CMS', () => {
  const sealed = seal('JBSWY3DPEHPK3PXP', 'secreto-del-cms')
  assert.ok(!sealed.includes('JBSWY3DPEHPK3PXP'))
  assert.notEqual(sealed, seal('JBSWY3DPEHPK3PXP', 'secreto-del-cms'), 'cada cifrado es distinto')
  assert.equal(unseal(sealed, 'secreto-del-cms'), 'JBSWY3DPEHPK3PXP')
  assert.equal(unseal(sealed, 'otro-secreto'), null)
  // Se cambia un carácter del interior: los del final pueden no alterar ningún byte al decodificar.
  const at = sealed.length - 5
  const tampered = sealed.slice(0, at) + (sealed[at] === 'A' ? 'B' : 'A') + sealed.slice(at + 1)
  assert.equal(unseal(tampered, 'secreto-del-cms'), null, 'manipulada, no se abre')
  for (const bad of [null, undefined, '', 'a.b', 42]) assert.equal(unseal(bad, 'secreto-del-cms'), null)
})

test('redirecciones heredadas: cualquier dirección antigua, hacia este sitio o hacia otro dominio', () => {
  assert.equal(redirectSource('https://old.example/es/blog/Danzas-Tipicas/?utm=1#x'), '/es/blog/Danzas-Tipicas/')
  assert.equal(
    redirectSource('/wp-content/uploads/2022/04/reglamento-interno-es.pdf'),
    '/wp-content/uploads/2022/04/reglamento-interno-es.pdf/',
  )
  assert.equal(redirectSource('/a/../b/'), null)
  assert.equal(redirectSource('/con espacio/'), null)
  for (const same of ['/atrações/raqchi', '/atrac\u0327o\u0303es/raqchi/', '/atra%c3%a7%C3%B5es/raqchi/'])
    assert.equal(redirectSource(same), '/atra%C3%A7%C3%B5es/raqchi/', same)
  assert.equal(redirectTarget('/tours/cusco'), '/tours/cusco/')
  assert.equal(redirectTarget('https://nuevo.example/guia/x/'), 'https://nuevo.example/guia/x/')
  for (const bad of ['javascript:alert(1)', '//evil.example', 'ftp://x.example/a', 'https://'])
    assert.equal(redirectTarget(bad), null, bad)
  assert.deepEqual(
    [pageNumber('3'), pageNumber('0'), pageNumber('x'), pageNumber(undefined), pageNumber('2.5')],
    [3, 1, 1, 1, 1],
  )
})

test('carga en bloque de redirecciones: una por línea, con las que no se entienden aparte', () => {
  const { rows, rejected } = parseRedirects(
    [
      'origen,destino',
      'https://old.example/es/blog/danzas/, https://es.example/cultura/danzas/',
      '/tours/vieja/;/tours/nueva/',
      '"/pt/passeios/x/"\t"https://pt.example/passeios/x/"',
      '# comentario',
      '',
      '/sin-destino/',
      '/igual/,/igual/',
      '/tours/vieja/,/tours/otra/',
      '/a/,javascript:alert(1)',
    ].join('\n'),
  )
  assert.deepEqual(rows, [
    { from: '/es/blog/danzas/', to: 'https://es.example/cultura/danzas/', line: 2 },
    { from: '/tours/vieja/', to: '/tours/otra/', line: 9 },
    { from: '/pt/passeios/x/', to: 'https://pt.example/passeios/x/', line: 4 },
  ])
  assert.deepEqual(
    rejected.map(item => item.line),
    [7, 8, 10],
    'la cabecera y los comentarios no cuentan como error; la última línea de un mismo origen gana',
  )
})

test('cada redirección va directa a su destino final y las que forman un bucle no se cargan', () => {
  const siteUrl = 'https://acme.example'
  const resolve = (list, saved = [], published = []) => {
    const parsed = parseRedirects(list.join('\n')).rows
    const { rows, loops } = resolveRedirects(parsed, new Map(saved), siteUrl, new Set(published))
    return { rows: Object.fromEntries(rows.map(row => [row.from, row.to])), loops }
  }
  assert.deepEqual(
    resolve(['/a/,/b/', '/b/,https://acme.example/c/', '/c/,https://es.example/d/'], [['/x/', '/y/']]),
    {
      rows: { '/a/': 'https://es.example/d/', '/b/': 'https://es.example/d/', '/c/': 'https://es.example/d/' },
      loops: [],
    },
    'una cadena se guarda en un solo salto, también si pasa por la dirección completa del sitio',
  )
  assert.deepEqual(resolve(['/a/,/b/'], [['/b/', '/c/']]).rows, { '/a/': '/c/' }, 'cuenta con las ya guardadas')
  assert.deepEqual(resolve(['/a/,/b/', '/b/,/a/', '/ok/,/tours/']), { rows: { '/ok/': '/tours/' }, loops: [1, 2] })
  assert.deepEqual(resolve(['/a/,/b/'], [['/b/', '/a/']]).loops, [1], 'un bucle con una ya guardada')
  assert.deepEqual(resolve(['/a/,https://acme.example/a/']).loops, [1], 'hacia sí misma con dirección completa')
  assert.deepEqual(resolve(['/a/,https://acme.example.org/a/']).loops, [], 'otro dominio no es este sitio')
  assert.deepEqual(
    resolve(['/a/,/b/'], [['/b/', '/c/']], ['/b/']).rows,
    { '/a/': '/b/' },
    'una página publicada es un destino final aunque quede una redirección antigua en su ruta',
  )
})

test('avisos a la API: lo publicado se reparte en avisos que caben en el contrato', () => {
  assert.deepEqual(
    contentEvents(new Map()),
    [{ event: 'content.changed', published: [] }],
    'sin nada publicado, un aviso vacío',
  )
  const urls = count => new Set(Array.from({ length: count }, (_, i) => `https://acme.example/p${i}/`))
  const [one] = contentEvents(new Map([['https://acme.example', urls(2)]]))
  assert.deepEqual(one.published, [
    { siteUrl: 'https://acme.example', urls: ['https://acme.example/p0/', 'https://acme.example/p1/'] },
  ])
  // 250 direcciones de un sitio: tres grupos de hasta 100.
  const [bulk] = contentEvents(new Map([['https://acme.example', urls(250)]]))
  assert.deepEqual(
    bulk.published.map(site => site.urls.length),
    [100, 100, 50],
  )
  // Más de 20 grupos: varios avisos.
  const many = contentEvents(
    new Map(Array.from({ length: 45 }, (_, i) => [`https://s${i}.example`, new Set([`https://s${i}.example/`])])),
  )
  assert.deepEqual(
    many.map(event => event.published.length),
    [20, 20, 5],
  )
})

test('las tarjetas automáticas ponen primero lo más afín y no dejan un artículo sin tours', () => {
  const tours = [
    { id: 1, title: 'Lares Trek 5 días en Cusco', category: 10, topics: [20] },
    { id: 2, title: 'Laguna Humantay en Cusco', category: 11, topics: [20] },
    { id: 3, title: 'Montaña de 7 colores en Cusco', category: 11, topics: [{ id: 20 }, 21] },
    { id: 4, title: 'Lago Titicaca', category: 12, topics: [] },
    {
      id: 5,
      title: 'Perú 13 días',
      category: 12,
      topics: null,
      components: [{ blockType: 'tour-facts', route: 'Arequipa - Colca - Puno' }],
    },
  ]
  const guide = { id: 9, title: 'Guía de la laguna HUMÁNTAY, Cusco', category: 30, topics: [20] }
  assert.deepEqual(closest(guide, tours, 8, true), [2, 1, 3], 'con los mismos temas decide el título; lo ajeno, fuera')
  assert.deepEqual(closest({ ...guide, topics: [20, 21] }, tours, 1, true), [3], 'más temas en común, antes')
  const dances = { id: 9, title: 'Danzas del Titicaca', category: 31, topics: [] }
  assert.deepEqual(closest(dances, tours, 8, true), [4, 1, 2, 3], 'sin temas en común, unas pocas por título')
  const puno = { ...dances, title: 'Danzas', path: '/puno/danzas/' }
  assert.equal(
    closest(puno, tours, 8, true)[0],
    5,
    'cuentan la ruta de la página y los lugares por los que pasa el tour',
  )
  assert.deepEqual(closest(dances, tours, 8, false), [])
})

test('con el servicio de imágenes, cada mercado muestra la imagen con su dirección, su texto y su título', t => {
  process.env.IMAGES_PUBLIC_URL = 'https://img.example/'
  t.after(() => delete process.env.IMAGES_PUBLIC_URL)
  const id = '0123456789abcdef'
  const media = {
    url: '/api/media/file/a.jpg',
    alt: 'Inca Trail',
    altTranslations: { es: 'Camino Inca', pt: 'Trilha Inca' },
    titles: { es: 'Puerta del Sol' },
    urlNames: { es: 'camino-inca-cusco' },
    imageId: id,
    variants: [480, 720, 1200, 1920].map(width => ({ width, height: width / 2, bytes: width * 100 })),
  }
  const imageFor = locale =>
    project.page(
      { id: 1, title: 'x', path: '/', image: media, components: [] },
      { locale, url: 'https://acme.example' },
    ).image
  const es = imageFor('es')
  assert.equal(es.url, `https://img.example/es/camino-inca-cusco-${id}-1920.webp`, 'el nombre escrito manda')
  assert.deepEqual([es.alt, es.title, es.width, es.height], ['Camino Inca', 'Puerta del Sol', 1920, 960])
  assert.deepEqual(
    es.variants.map(variant => variant.width),
    [480, 720, 1200, 1920],
  )
  assert.equal(imageFor('pt').url, `https://img.example/pt/trilha-inca-${id}-1920.webp`, 'sin nombre, el del texto')
  assert.equal('title' in imageFor('pt'), false)
  assert.equal(imageFor('en').url, `https://img.example/en/inca-trail-${id}-1920.webp`)

  const panel = publishAddresses({ doc: media })
  assert.equal(panel.sizes.card.width, 720, 'el panel también la pide al servicio')
  assert.match(panel.thumbnailURL, /-720\.webp$/)
  delete process.env.IMAGES_PUBLIC_URL
  assert.equal(publishAddresses({ doc: media }), media)
  assert.equal(imageFor('es').url, '/api/media/file/a.jpg', 'sin el servicio, la del CMS')
})

test('cada hueco de la plantilla recibe el recorte con su forma, y el móvil el suyo o su propia foto', t => {
  process.env.IMAGES_PUBLIC_URL = 'https://img.example'
  t.after(() => delete process.env.IMAGES_PUBLIC_URL)
  const cuts = { '2x1': [1200, 1920], '3x2': [480, 720, 1200], '3x4': [480, 720, 1080], '1x1': [240, 480, 720] }
  const photo = (letter, frames = cuts) => ({
    url: '/x.jpg',
    alt: letter,
    imageId: letter.repeat(16),
    variants: [
      ...[480, 1920].map(width => ({ frame: null, width, height: width / 2, bytes: 9 })),
      ...Object.entries(frames).flatMap(([frame, widths]) =>
        widths.map(width => ({ frame, width, height: Math.round((width * frame[2]) / frame[0]), bytes: 9 })),
      ),
    ],
  })
  const show = (component, data) =>
    project.page(
      { id: 1, title: 'x', path: '/', components: [{ id: '1', heading: 'h', ...component, ...data }] },
      { locale: 'es', url: 'https://acme.example' },
    ).components[0]
  const file = ({ url }) => url.replace(/^.*-(?=[a-f]{16}-)/, '').replace(/^([a-f])\1{15}/, '$1')

  const hero = { blockType: 'hero' }
  const a = photo('a')
  const same = show(hero, { image: a }).image
  assert.deepEqual([file(same), file(same.small)], ['a-2x1-1920.webp', 'a-3x4-1080.webp'])
  assert.equal(same.small.variants.length, 3)
  assert.equal('focus' in same, false)
  const own = show(hero, { image: { ...a, focalX: 80, focalY: 50 }, smallImage: photo('b') }).image
  assert.deepEqual([file(own), file(own.small)], ['a-2x1-1920.webp', 'b-3x4-1080.webp'], 'otra foto en el móvil')
  assert.deepEqual(own.focus, { x: 80, y: 50 })
  // De antes de los recortes, o ya con esa forma: la foto entera.
  const old = show(hero, { image: photo('c', {}) }).image
  assert.deepEqual([file(old), 'small' in old], ['c-1920.webp', false])

  const item = { title: 't', image: a }
  const mosaic = show({ blockType: 'features' }, { items: [item] }).items[0].image
  assert.deepEqual([file(mosaic), file(mosaic.small)], ['a-3x2-1200.webp', 'a-3x4-1080.webp'])
  const cards = show({ blockType: 'features' }, { style: 'cards', items: [item] }).items[0].image
  assert.deepEqual([file(cards), 'small' in cards], ['a-3x2-1200.webp', false])
  assert.equal(file(show({ blockType: 'gallery' }, { images: [a] }).images[0]), 'a-3x4-1080.webp')
  assert.equal(file(show({ blockType: 'logos' }, { items: [{ name: 'n', image: a }] }).items[0].image), 'a-480.webp')
})

test('el panel sabe la medida ideal de cada hueco y avisa de una foto pequeña', () => {
  assert.deepEqual(idealSize(imageSlots.hero.wide), { width: 1920, height: 960 })
  assert.deepEqual(idealSize(imageSlots.hero.small), { width: 1080, height: 1440 })
  assert.equal(idealSize(imageSlots.full.wide).height, undefined)
  assert.deepEqual(fitIn({ width: 3000, height: 2000 }, imageSlots.hero.wide), {
    width: 3000,
    height: 1500,
    small: false,
  })
  assert.deepEqual(fitIn({ width: 1000, height: 600 }, imageSlots.hero.small), { width: 450, height: 600, small: true })
  assert.equal(fitIn({}, imageSlots.hero.wide), null)
})

test('el nombre de la dirección sale del texto alternativo y después ya no cambia con él', () => {
  const none = { en: null, es: null, pt: null }
  assert.deepEqual(urlNames(undefined, undefined), none)
  assert.deepEqual(urlNames({ es: ' ' }, { es: 'Montaña de 7 colores' }), { ...none, es: 'montana-de-7-colores' })
  assert.deepEqual(urlNames({ es: 'Camino Inca' }, { es: 'Otro texto' }), { ...none, es: 'camino-inca' })
})

test('un archivo subido va al servicio de imágenes, y lo que se sustituye o se borra se retira de él', async t => {
  const calls = []
  let answer = () => Response.json({ id: 'a'.repeat(16), variants: [{ width: 480, height: 240, bytes: 9 }] })
  const before = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const token = init.headers.Authorization.replace('Bearer ', '')
    const signed = init.body ?? `delete:${url.split('/').at(-1)}`
    calls.push([init.method, url, verifyBody(token, signed, process.env.PLATFORM_TOKEN_SECRET, 'platform-images')])
    return answer()
  }
  process.env.IMAGES_SERVICE_URL = 'http://images:3005'
  process.env.PLATFORM_TOKEN_SECRET = 'p'.repeat(40)
  t.after(() => {
    globalThis.fetch = before
    for (const name of ['IMAGES_PUBLIC_URL', 'IMAGES_SERVICE_URL', 'PLATFORM_TOKEN_SECRET']) delete process.env[name]
  })
  const warnings = []
  const req = {
    file: { data: Buffer.from('foto') },
    i18n: { language: 'es' },
    payload: { logger: { warn: message => warnings.push(message) } },
  }
  assert.deepEqual(await storeUpload({ data: { alt: 'a' }, req }), { alt: 'a' }, 'sin el servicio, nada cambia')
  process.env.IMAGES_PUBLIC_URL = 'https://img.example'
  assert.deepEqual(await storeUpload({ data: { alt: 'a' }, req: {} }), { alt: 'a' }, 'editar la ficha no sube nada')
  assert.equal(calls.length, 0)

  const saved = await storeUpload({ data: { alt: 'a', focalX: 80, focalY: 20 }, req })
  assert.equal(saved.imageId, 'a'.repeat(16))
  assert.equal(saved.variants.length, 1)

  answer = () => new Response(null, { status: 204 })
  await replaceStored({ doc: saved, previousDoc: saved, req })
  assert.equal(calls.length, 1, 'la misma imagen no se borra')
  await replaceStored({ doc: saved, previousDoc: { imageId: 'b'.repeat(16) }, req })
  await removeStored({ doc: saved, req })
  assert.deepEqual(calls, [
    ['POST', 'http://images:3005/v1/images?x=80&y=20', true],
    ['DELETE', `http://images:3005/v1/images/${'b'.repeat(16)}`, true],
    ['DELETE', `http://images:3005/v1/images/${'a'.repeat(16)}`, true],
  ])

  answer = () => new Response(null, { status: 422 })
  await assert.rejects(storeUpload({ data: {}, req }), { status: 400 })
  answer = () => {
    throw new Error('sin red')
  }
  await assert.rejects(storeUpload({ data: {}, req }), { status: 503 })
  await removeStored({ doc: saved, req })
  assert.equal(warnings.length, 1, 'borrar la ficha no depende del servicio')
})

test('editar una imagen ya publicada parte de la foto entera del servicio', async t => {
  const before = globalThis.fetch
  const asked = []
  let status = 200
  globalThis.fetch = async url => {
    asked.push(url)
    return new Response(status === 200 ? 'foto' : null, { status })
  }
  process.env.IMAGES_SERVICE_URL = 'http://images:3005'
  t.after(() => {
    globalThis.fetch = before
    for (const name of ['IMAGES_PUBLIC_URL', 'IMAGES_SERVICE_URL']) delete process.env[name]
  })
  const id = 'a'.repeat(16)
  const doc = {
    filename: 'andenes.jpg',
    imageId: id,
    focalX: 50,
    focalY: 50,
    variants: [
      { frame: null, width: 1920, height: 960, bytes: 9 },
      { frame: '3x4', width: 720, height: 960, bytes: 9 },
    ],
  }
  const edit = async (data, uploadEdits, stored = doc) => {
    const req = {
      query: { uploadEdits },
      i18n: { language: 'es' },
      payload: { findByID: async () => stored },
    }
    const args = await openStored({ args: { id: 6, data }, operation: 'update', req })
    return { file: req.file, edits: req.query.uploadEdits, overwrite: args.overwriteExistingFiles }
  }
  const whole = { width: 100, height: 100, x: 0, y: 0 }
  assert.equal((await edit({ focalX: 85 })).file, undefined, 'sin el servicio lo hace Payload')
  process.env.IMAGES_PUBLIC_URL = 'https://img.example'
  assert.equal((await edit({ alt: 'x' })).file, undefined)
  assert.equal((await edit({ focalX: 50, focalY: 50 })).file, undefined, 'el mismo punto no rehace nada')
  assert.equal((await edit({ focalX: 85 }, undefined, { filename: 'a.jpg' })).file, undefined, 'aún en el CMS')
  assert.deepEqual(asked, [])

  const moved = await edit({}, { crop: whole, focalPoint: { x: '85', y: '50' } })
  assert.deepEqual(
    [moved.file.name, moved.file.mimetype, String(moved.file.data)],
    ['andenes.webp', 'image/webp', 'foto'],
  )
  assert.deepEqual(moved.edits, { focalPoint: { x: '85', y: '50' } }, 'sin un recorte que no recorta')
  assert.equal(moved.overwrite, false)
  assert.deepEqual(asked, [`http://images:3005/es/${id}-1920.webp`])
  const crop = { crop: { ...whole, width: 40 }, focalPoint: { x: 50, y: 50 } }
  const cropped = await edit({}, crop, { ...doc, filename: 'andenes.webp' })
  assert.deepEqual([cropped.edits, cropped.overwrite], [crop, true])
  assert.ok((await edit({ focalX: 85 })).file)
  status = 500
  await assert.rejects(edit({ focalX: 85 }), { status: 503 })
})

test('al guardar, la ficha recibe el nombre de cada dirección sin perder el que ya tenía', () => {
  const saved = nameAddresses({
    data: { altTranslations: { pt: 'Trilha Inca' } },
    originalDoc: { urlNames: { es: 'camino-inca' }, altTranslations: { es: 'Otro' } },
  })
  assert.deepEqual(saved.urlNames, { en: null, es: 'camino-inca', pt: 'trilha-inca' })
})

test('Cloudflare entrega una imagen a través del CMS, y nada que no sea una imagen', async t => {
  const before = globalThis.fetch
  t.after(() => (globalThis.fetch = before))
  process.env.IMAGES_SERVICE_URL = 'http://images:3005'
  const asked = []
  let stored = () => new Response('webp', { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public' } })
  globalThis.fetch = async url => {
    asked.push(url)
    if (!url.startsWith('https://cms.illapa.com/imagenes/')) return stored()
    return publishedImage(url.replace('https://cms.illapa.com/imagenes', ''))
  }
  const visit = (path, method = 'GET') => edge.fetch(new Request(`https://img.illapa.com${path}`, { method }))
  const path = '/es/camino-inca-0123456789abcdef-480.webp'

  const image = await visit(path)
  assert.equal(await image.text(), 'webp')
  assert.match(image.headers.get('cache-control'), /immutable/)
  assert.equal(image.headers.get('x-robots-tag'), null, 'los buscadores sí ven esta dirección')
  assert.deepEqual(asked, [`https://cms.illapa.com/imagenes${path}`, `http://images:3005${path}`])
  assert.equal((await visit(path.replace('-480', '-3x4-480'))).status, 200, 'los recortes también')
  assert.equal((await publishedImage(path)).headers.get('x-robots-tag'), 'noindex')

  asked.length = 0
  assert.equal((await visit(path, 'POST')).status, 405)
  for (const other of ['/v1/images', '/admin', '/es/../../admin', '/es/foto.webp'])
    assert.equal((await visit(other)).status, 404, other)
  assert.deepEqual(asked, [])
  assert.equal((await publishedImage('/v1/images')).status, 404)
  assert.deepEqual(asked, [], 'el CMS tampoco reenvía otra cosa')

  stored = () => new Response(null, { status: 404 })
  assert.equal((await visit(path)).status, 404)
  stored = () => Promise.reject(new Error('sin servicio'))
  const down = await visit(path)
  assert.deepEqual([down.status, down.headers.get('cache-control')], [502, 'no-store'])
})
