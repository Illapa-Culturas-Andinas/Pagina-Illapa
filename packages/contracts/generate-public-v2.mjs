// ADR-007 §2.8: writes public-v2.openapi.json. Limits mirror isPublicPageV2
// (public-page-v2.ts); parameters, errors and headers mirror v1 (public/query.ts, public/http.ts).
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { navigationOpenAPI } from './public-navigation-v2.openapi.mjs'
import { generatePublicV2Client } from './generate-public-v2-client.mjs'
import { settingsImageOpenAPI, settingsOpenAPI } from './public-settings-v2.openapi.mjs'

import { publicSettingsImageV2Path } from './public-settings-v2.ts'

const route = { type: 'string', maxLength: 240, pattern: '^/(.*/)?$', description: 'Canonical route: starts and ends with /.' }
const text = maxLength => ({ type: 'string', maxLength })
const optionalText = text(20000)
const object = (required, properties, extra = {}) => ({ type: 'object', required, properties, additionalProperties: false, ...extra })
const array = (items, maxItems, extra = {}) => ({ type: 'array', maxItems, items, ...extra })
const ref = name => ({ $ref: `#/components/schemas/${name}` })
// TER-46/47: every component may name the instance it comes from (additive).
const component = (type, required, properties) => object(['type', ...required], { type: { const: type }, ...properties, instance: ref('ComponentInstance') })
const headers = {
  'Cache-Control': { required: true, schema: { const: 'private, no-store, max-age=0' } },
  'X-Robots-Tag': { required: true, schema: { const: 'noindex, nofollow' } },
  'X-Content-Type-Options': { required: true, schema: { const: 'nosniff' } },
}
const error = (code, message) => object(['error'], { error: object(['code', 'message'], { code: { const: code }, message: { const: message } }) })
const reply = (description, schema) => ({ description, headers, content: { 'application/json': { schema } } })

const components = {
  Heading: component('heading', ['level', 'text'], { level: { enum: [2, 3, 4, 5, 6] }, text: text(500) }),
  RichText: component('rich-text', ['body'], { body: ref('RichNode') }),
  Faq: component('faq', ['items'], { items: array(object(['question', 'answer'], { question: text(500), answer: text(4000) }), 30) }),
  ImageBlock: component('image', ['image'], { heading: optionalText, image: { oneOf: [ref('PublicImage'), ref('ExternalImage')] } }),
  Video: component('video', ['provider', 'videoId', 'title'], { provider: { enum: ['youtube', 'vimeo'] },
    videoId: { type: 'string', maxLength: 20, pattern: '^[A-Za-z0-9_-]+$' }, title: text(500) }),
  Gallery: component('gallery', ['items'], { heading: optionalText, items: array(object(['image'], { image: ref('PublicImage'), caption: optionalText }), 24) }),
  ListBlock: component('list', ['style', 'items'], { style: { enum: ['bullet', 'number'] }, items: array(text(1000), 50) }),
  Links: component('links', ['items'], { items: array({ oneOf: [
    object(['kind', 'label', 'target'], { kind: { const: 'internal' }, label: text(500), target: ref('PublicLinkV2') }),
    object(['kind', 'label', 'url'], { kind: { const: 'external' }, label: text(500), url: { type: 'string', maxLength: 2000, pattern: '^https://' } },
      { description: 'Public https address validated by shape; the CMS never fetches it.' }),
  ] }, 30) }),
  Itinerary: component('itinerary', ['stages'], { stages: array(object(['day', 'title', 'description'], { day: { type: 'integer', minimum: 1 }, title: text(500), description: text(4000) }), 60) }),
  TableBlock: component('table', ['caption', 'columns', 'rows'], { caption: text(500), columns: array(text(500), 8),
    rows: array(array(text(500), 8), 60, { description: 'Each row has at most as many cells as there are columns.' }) }),
  Cta: component('cta', ['heading', 'label', 'target'], { heading: text(500), text: optionalText, label: text(200), target: ref('PublicLinkV2') }),
  RelatedContent: component('related-content', ['heading', 'items'], { heading: text(500), items: array(ref('PublicLinkV2'), 12) }),
  Hero: component('hero', ['heading', 'image'], { heading: text(500), text: optionalText, image: ref('PublicImage') }),
}
const types = { Heading: 'heading', RichText: 'rich-text', Faq: 'faq', ImageBlock: 'image', Video: 'video', Gallery: 'gallery', ListBlock: 'list',
  Links: 'links', Itinerary: 'itinerary', TableBlock: 'table', Cta: 'cta', RelatedContent: 'related-content', Hero: 'hero' }

const siteId = { name: 'siteId', in: 'query', required: true,
  description: 'Una vez. Identificador de sitio admitido por PUBLIC_READ_SITE_IDS.',
  schema: { type: 'string', maxLength: 64, pattern: '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$' } }

const page = object(['schemaVersion', 'kind', 'siteId', 'pathname', 'title', 'summary', 'seo', 'breadcrumbs', 'components'], {
      schemaVersion: { const: 2 }, kind: { const: 'page' }, siteId: text(64), pathname: route, title: text(500), summary: text(4000),
      seo: object(['title', 'description', 'indexIntent'], { title: text(500), description: text(4000), indexIntent: { enum: ['index', 'noindex'] } }),
      breadcrumbs: array(ref('PublicLinkV2'), 10),
      components: array(ref('PublicComponentV2'), 100, { description: 'Effective order decided by the CMS; renderers must not reorder, filter or merge.' }),
      composition: ref('Composition'),
      profile: ref('PublicProfileV2'),
    })
const navigation = navigationOpenAPI({ array, object, ref, reply, siteId, page })

const document = {
  openapi: '3.1.0',
  info: { title: 'Illapa CMS public read API v2', version: '2.3.0',
    description: 'ADR-007 §2.8: additive contracts for unified pages and published site settings. v1 stays frozen. The page projection reuses the v1 core: route claim, attested event, exact native version, fingerprint, site lifecycle and media/link availability. 2.1.0 (TER-46/47, ADR-009): components arrive in the effective order decided by the CMS (latest publication of the linked global template combined with the approved page revision); each names its instance and origin, and `composition` traces the page revision and template publication used. Hidden instances are never part of the response.' },
  servers: [{ url: '/' }],
  security: [],
  paths: { ...navigation.paths, '/public/v2/page': { get: {
    operationId: 'getPageV2', summary: 'Read a published unified page',
    parameters: [
      siteId,
      { name: 'pathname', in: 'query', required: true, description: 'Exactly once; same normalization and reserved first segments as v1. No other query parameters.',
        schema: { type: 'string', minLength: 1, maxLength: 240, pattern: '^/(?!/)[A-Za-z0-9/_.-]*$' } },
    ],
    responses: {
      200: reply('Published unified page, validated by the server with isPublicPageV2', ref('PublicPageV2')),
      400: reply('Invalid request', ref('Error400')),
      404: reply('Content unavailable: unknown or disallowed site, absent route, legacy collection or content not publicly available', ref('Error404')),
      503: reply('Service unavailable: no allowlist configured or stored data failing projection', ref('Error503')),
    },
  } }, '/public/v2/settings': { get: {
    operationId: 'getSettingsV2', summary: 'Leer los ajustes publicados del sitio', parameters: [siteId],
    responses: {
      200: reply('Ajustes del sitio activo con navegación y medios públicos aprobados', ref('PublicSettingsV2')),
      400: reply('Solicitud inválida', ref('Error400')),
      404: reply('Ajustes o sitio activo no disponibles', ref('Error404')),
      503: reply('Lectura pública no disponible', ref('Error503')),
    },
  } }, [publicSettingsImageV2Path]: settingsImageOpenAPI(siteId) },
  components: { schemas: {
    ...settingsOpenAPI({ array, object, ref }),
    PublicPageV2: page,
    PublicProfileV2: object(['key', 'kind', 'version', 'data'], {
      key: { type: 'string', maxLength: 61, pattern: '^(?:[a-z][a-z-]*|declarative:[a-z][a-z0-9-]*)$' },
      kind: { enum: ['generic', 'home', 'institutional', 'commercial-hub', 'library', 'tour', 'destination', 'experience', 'article', 'category-landing', 'declarative'] },
      version: { type: 'integer', minimum: 1 },
      data: { type: 'object', maxProperties: 40, additionalProperties: { oneOf: [ref('ProfileScalar'), ref('RichNode'), ref('PublicLinkV2'), ref('ProfileRow'), array(ref('ProfileRow'), 100)] },
        description: 'Explicit projection of the selected profile. Declarative data includes only isPublic attributes. Tour productIdentity and CTA commercialReference/verificationEvidence are private and never emitted.' },
    }),
    ProfileScalar: { oneOf: [text(50000), { type: 'integer' }, { type: 'boolean' }] },
    ProfileRow: { type: 'object', maxProperties: 40, additionalProperties: { oneOf: [ref('ProfileScalar'), ref('RichNode'), ref('PublicLinkV2')] } },
    ...navigation.schemas,
    ComponentInstance: { description: 'Instance a component comes from. Absent on the introduction projected from the page body.', oneOf: [
      object(['id', 'origin', 'slotId'], { id: { type: 'string', maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' }, origin: { const: 'template' }, schemaVersion: { const: 1 },
        slotId: { type: 'string', maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Stable slot identity of the linked global template.' } }),
      object(['id', 'origin'], { id: { type: 'string', maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' }, origin: { const: 'local' }, schemaVersion: { const: 1 } }),
    ] },
    Composition: object(['page', 'template'], {
      page: object(['id', 'version'], { id: { type: 'string', maxLength: 32, pattern: '^[1-9][0-9]*$' }, version: { type: 'string', maxLength: 32, pattern: '^[1-9][0-9]*$', description: 'Approved native revision served.' } }),
      template: { oneOf: [{ type: 'null', description: 'Free page: no linked template.' },
        object(['id', 'version', 'mode'], { id: { type: 'string', maxLength: 32, pattern: '^[1-9][0-9]*$' }, version: { type: 'integer', minimum: 1, description: 'Template publication whose structure decided order and inherited composition.' }, mode: { enum: ['fixed', 'flexible'] } })] },
    }, { description: 'Sent by the CMS since 2.1.0; optional for consumers of earlier responses.' }),
    PublicComponentV2: { oneOf: Object.keys(components).map(ref), discriminator: { propertyName: 'type',
      mapping: Object.fromEntries(Object.entries(types).map(([name, type]) => [type, `#/components/schemas/${name}`])) } },
    PublicLinkV2: object(['pathname', 'title'], { pathname: route, title: text(500) }),
    ExternalImage: object(['source', 'url', 'alt', 'license', 'credit'], { source: { const: 'external' },
      url: { type: 'string', maxLength: 2000, pattern: '^https://' }, alt: { ...text(500), minLength: 1 }, license: { ...text(500), minLength: 1 }, credit: { ...text(500), minLength: 1 } },
      { description: 'Exact host authorized by the current published site settings. Page approval binds URL, alt, license and credit. The CMS never fetches this URL.' }),
    PublicImage: object(['title', 'alt', 'urls'], { title: optionalText, alt: optionalText,
      urls: object(['original', 'card', 'hero'], Object.fromEntries(['original', 'card', 'hero'].map(variant => [variant, { type: 'string', maxLength: 2000, pattern: '^/' }]))) }),
    RichNode: { type: 'object', required: ['type'], description: 'Published Lexical node; depth below 30, at most 1000 children per node.',
      properties: { type: text(40), children: array(ref('RichNode'), 1000) } },
    ...components,
    Error400: error('INVALID_REQUEST', 'Invalid request'),
    Error404: error('NOT_FOUND', 'Content unavailable'),
    Error503: error('UNAVAILABLE', 'Service unavailable'),
  } },
}

export const clientV2 = generatePublicV2Client(document)
export const specV2 = JSON.stringify(document, null, 2) + '\n'
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(fileURLToPath(new URL('./public-v2.openapi.json', import.meta.url)), specV2)
  writeFileSync(fileURLToPath(new URL('./public-v2.client.ts', import.meta.url)), clientV2)
}
