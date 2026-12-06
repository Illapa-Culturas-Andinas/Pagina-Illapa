// Source of truth for the versioned OpenAPI artifact. Run `pnpm openapi:generate`.
import { galleryItems, pageSectionsLimit, relatedLinks, sourceURLPattern } from './public-content-v1.ts'
import { navigationItems, navigationSubItems, relatedTerms } from './public-catalog-v1.ts'
import { publicPathnameInputPattern, publicPathnameLength } from './public-pathname-v1.ts'
import { declarativeDatePattern, declarativeFieldKeyPattern, declarativeFieldsLimit, declarativeIntegerBound, declarativeRecordIdPattern, declarativeRecordsLimit, declarativeTypePattern } from './public-declarative-v1.ts'
import { publicErrorsV1 } from './public-errors-v1.ts'
const ref = name => ({ $ref: `#/components/schemas/${name}` })
const str = { type: 'string' }
const internalPath = { type: 'string', maxLength: publicPathnameLength, pattern: '^/(?:[a-z0-9][a-z0-9_.-]*/)*$' }
const httpUrl = { type: 'string', pattern: sourceURLPattern, description: 'Absolute HTTP(S) URL with a host and no credentials.' }
const obj = (properties, required = Object.keys(properties), extra = false) => ({ type: 'object', properties, required, additionalProperties: extra })
const listing = properties => ({ ...obj(properties), allOf: [{ if: { properties: { truncated: { const: true } }, required: ['truncated'] },
  then: { properties: { page: { const: 100 }, nextPage: { type: 'null' } } } }] })
const arr = (items, maxItems) => ({ type: 'array', items, ...(maxItems === undefined ? {} : { maxItems }) })
const choice = values => ({ type: 'string', enum: values })
const link = ref('PublicLink')
const rich = ref('RichNode')
const image = ref('PublicImage')
const optionalImage = { oneOf: [image, { type: 'null' }] }
const imageUrl = { type: 'string', pattern: '^/public/v1/image\\?' }
const termSlug = { type: 'string', maxLength: 80, pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$' }
const truncatedChildren = { type: 'boolean', description: `True when more than ${relatedLinks} published direct children exist. Only the first ${relatedLinks} are considered, so fewer may be returned when some are unavailable.` }
const models = ['tours', 'destinations', 'experiences', 'articles', 'pages']
const schemaVersion = { const: 1 }
const details = {
  tours: obj({ durationDays: { type: 'number' }, difficulty: choice(['easy', 'moderate', 'challenging', 'expert']), itinerary: arr(obj({ stage: { type: 'number' }, title: str, description: rich })), inclusions: arr(str), exclusions: arr(str), faq: arr(obj({ question: str, answer: str })), cta: obj({ label: str }) }, ['durationDays', 'itinerary', 'inclusions', 'exclusions', 'faq']),
  destinations: obj({ geographicDescription: str, parent: { oneOf: [link, { type: 'null' }] }, children: arr(link, relatedLinks), childrenTruncated: truncatedChildren }),
  experiences: obj({ activityIdentity: str }),
  articles: obj({ primaryTopic: str, searchIntent: str, authorName: str, editorialKind: choice(['guide', 'pillar', 'cluster', 'comparison']), sources: arr(obj({ label: str, url: httpUrl, consultedAt: str })), reviewedAt: str, contentUpdatedAt: str }, ['primaryTopic', 'searchIntent', 'authorName', 'editorialKind', 'sources']),
  pages: obj({ pageKind: choice(['home', 'institutional', 'commercial-hub', 'library']), sections: arr({ oneOf: ['Prose', 'Selection', 'GovernedImage', 'Hero', 'Cta', 'Gallery'].map(name => ref(`${name}Section`)) }, pageSectionsLimit) }),
}
const common = { schemaVersion, siteId: str, pathname: internalPath, title: str, summary: str, body: rich,
  media: obj({ hero: optionalImage, social: optionalImage, gallery: arr(image, 100) }),
  seo: obj({ title: str, description: str, indexIntent: choice(['noindex', 'index']), openGraphTitle: str, openGraphDescription: str }, ['title', 'description', 'indexIntent']),
  breadcrumbs: arr(obj({ pathname: internalPath, title: str })),
  contextualLinks: arr(obj({ label: str, target: link })),
  related: { type: 'object', properties: Object.fromEntries(models.map(model => [model, arr(link)])), additionalProperties: false },
  highlights: arr(obj({ target: link, caption: str }, ['target'])),
}
const siteId = { name: 'siteId', in: 'query', required: true, schema: { type: 'string', pattern: '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$', maxLength: 64 } }
const routeInput = `ASCII route starting with one /. The server lowercases it, turns _ into -, collapses repeated - and /, and appends the trailing slash; the generated client applies the same rules before sending. Percent encoding, query, fragment, segments starting with ., - or _, reserved first segments (admin, api, _next, _vercel, favicon.ico, robots.txt, sitemap*) and canonical forms longer than ${publicPathnameLength} characters are rejected.`
const pathname = { name: 'pathname', in: 'query', required: true, description: `${routeInput} A content response carries the canonical form.`, schema: { type: 'string', minLength: 1, maxLength: publicPathnameLength, pattern: publicPathnameInputPattern } }
const parameter = (name, schema, required = false, description) => ({ name, in: 'query', required, schema, ...(description ? { description } : {}) })
const responseHeaders = {
  'Cache-Control': { description: 'Always private, no-store, max-age=0', required: true, schema: { const: 'private, no-store, max-age=0' } },
  'X-Robots-Tag': { description: 'Always noindex, nofollow', required: true, schema: { const: 'noindex, nofollow' } },
  'X-Content-Type-Options': { description: 'Always nosniff', required: true, schema: { const: 'nosniff' } },
}
const imageHeaders = { ...responseHeaders, 'Content-Security-Policy': { description: 'Always sandboxed', required: true, schema: { const: "default-src 'none'; sandbox" } }, 'Content-Type': { description: 'Always image/webp, including empty error responses. OpenAPI tools ignore this entry and use the declared content type.', required: true, schema: { const: 'image/webp' } } }
const json = name => ({ 'application/json': { schema: ref(name) } })
const success = name => ({ description: 'Published public projection', headers: responseHeaders, content: json(name) })
const error = (status, image = false) => ({ description: publicErrorsV1[status].message, headers: image ? imageHeaders : responseHeaders,
  ...(image ? {} : { content: { 'application/json': { schema: ref(`Error${status}`) } } }) })
const responses = (name, image = false) => ({ '200': image ? { description: 'Approved WebP bytes', headers: { ...imageHeaders, 'Content-Length': { description: 'Byte length, also sent for HEAD', required: true, schema: { type: 'string', pattern: '^[0-9]+$' } } }, content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } } } : success(name), '400': error(400, image), '404': error(404, image), '503': error(503, image) })
const imageParams = [siteId,
  parameter('pathname', pathname.schema, false, `Route uses only, together with section or slot. ${routeInput}`),
  parameter('section', { type: 'integer', minimum: 0, maximum: 99 }, false, 'Native Page block index'),
  parameter('slot', choice(['hero', 'social', 'gallery']), false, 'Editorial media of a route'),
  parameter('item', { type: 'integer', minimum: 0, maximum: 99 }, false, `Gallery position: required for slot=gallery, and up to ${galleryItems - 1} inside a gallery block`),
  parameter('brand', choice(['logo', 'favicon']), false, 'Site branding'),
  parameter('model', choice(['categories', 'tags']), false, 'Term image, together with term'),
  parameter('term', termSlug, false, 'Term slug'),
  parameter('variant', choice(['original', 'card', 'hero']), true),
  parameter('generation', { type: 'string', pattern: '^[a-f0-9]{32}$' }, true, 'Opaque approved snapshot generation')]
const imageOp = method => ({ operationId: method === 'get' ? 'getImage' : 'headImage', summary: method === 'get' ? 'Get an approved image' : 'Inspect an approved image', parameters: imageParams, responses: method === 'get' ? responses(null, true) : Object.fromEntries(Object.entries(responses(null, true)).map(([code, value]) => [code, { ...value, content: undefined }])), description: 'Follow the relative URL from a content, settings or term response. Exactly one target is accepted: pathname with section (and item for a gallery block), pathname with slot, brand, or model with term. Only a currently published use is available; error responses have no body.' })

const declarativeType = { type: 'string', maxLength: 48, pattern: declarativeTypePattern }
const declarativeId = { type: 'string', pattern: declarativeRecordIdPattern, description: 'Record identifier: a positive 32-bit integer as text. It is the sequential internal key, so it reveals creation order; it is not a secret, a slug or an opaque token. A different public identifier is an open decision (ADR-004).' }
// One closed object per value type, so generated clients get a discriminated union.
const fieldOf = (types, value) => obj({ key: { type: 'string', pattern: declarativeFieldKeyPattern }, label: { type: 'string', minLength: 1, maxLength: 80 }, type: choice(types), value })
const declarativeField = { description: 'Plain text label and value: never interpreted as markup. `type` determines the JSON type of `value`.', oneOf: [
  fieldOf(['text', 'textarea', 'select'], str),
  fieldOf(['date'], { type: 'string', format: 'date', pattern: declarativeDatePattern, description: 'Real calendar date YYYY-MM-DD, years 0001 to 9999.' }),
  fieldOf(['integer'], { type: 'integer', minimum: -declarativeIntegerBound, maximum: declarativeIntegerBound }),
  fieldOf(['boolean'], { type: 'boolean' }),
] }
const recordItem = { id: declarativeId, typeVersion: { type: 'integer', minimum: 1, maximum: 1000 }, fields: arr(ref('DeclarativeField'), declarativeFieldsLimit) }

export const openapi = {
  openapi: '3.1.0', info: { title: 'Illapa CMS public read API', version: '1.2.0', description: 'Candidate TER-13 contract, not yet accepted by its consumer. Covers the seven implemented public routes. 1.1.0 added the TER-42 declarative records, additively. 1.2.0 adds a governed favicon image use for settings v2. The v1 settings DTO retains its existing fields and shapes.' },
  servers: [{ url: '/' }], security: [],
  paths: {
    '/public/v1/content': { get: { operationId: 'getContent', summary: 'Read published content', parameters: [siteId, pathname], responses: responses('PublicContentV1') } },
    '/public/v1/listing': { get: { operationId: 'getListing', summary: 'List published content or taxonomy terms', description: 'Content pages count effectively available documents after media withdrawal. Pages are filled up to limit when enough items remain. nextPage is set only when another available item exists inside pages 1–100. On page 100, truncated is true when more available items exist outside that window; false means the real end. Requests beyond the end return an empty items array. Term pages are ordered by slug.', parameters: [siteId, parameter('model', choice([...models, 'categories', 'tags']), true), parameter('category', { type: 'string', pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$', maxLength: 80 }, false, 'Only content models; forbidden for categories and tags'), parameter('tag', { type: 'string', pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$', maxLength: 80 }, false, 'Only content models; forbidden for categories and tags'), parameter('related', pathname.schema, false, `Hub filter, content models only: documents that name the published route at this pathname in a relationship field or as parent. An unavailable route matches nothing. ${routeInput}`), parameter('page', { type: 'integer', minimum: 1, maximum: 100, default: 1 }), parameter('limit', { type: 'integer', minimum: 1, maximum: 25, default: 10 })], responses: responses('PublicListingV1') } },
    '/public/v1/settings': { get: { operationId: 'getSettings', summary: 'Read published site settings', parameters: [siteId], responses: responses('PublicSettingsV1') } },
    '/public/v1/term': { get: { operationId: 'getTerm', summary: 'Read hub data for a published term', description: 'Does not assign the term a public URL or authorize indexing.', parameters: [siteId, parameter('model', choice(['categories', 'tags']), true), parameter('slug', termSlug, true)], responses: responses('PublicTermV1') } },
    '/public/v1/image': { get: imageOp('get'), head: imageOp('head') },
    '/public/v1/records': { get: { operationId: 'getRecords', summary: 'List published records of an exposed declarative type',
      description: 'Only records whose latest lifecycle decision is the publication of an approved revision, written against a type version whose latest governed decision is enable. Each field is an attribute marked public. Ordered by record id. An unknown, private or fully withdrawn type returns 404. nextPage and truncated follow the listing window rules: pages 1–100.',
      parameters: [siteId, parameter('type', declarativeType, true), parameter('page', { type: 'integer', minimum: 1, maximum: 100, default: 1 }), parameter('limit', { type: 'integer', minimum: 1, maximum: declarativeRecordsLimit, default: 10 })], responses: responses('PublicRecordsV1') } },
    '/public/v1/record': { get: { operationId: 'getRecord', summary: 'Read one published record of an exposed declarative type',
      description: 'Same visibility rules as the record listing. Withdrawn, archived, unpublished or unexposed records return 404.',
      parameters: [siteId, parameter('type', declarativeType, true), parameter('id', declarativeId, true)], responses: responses('PublicRecordV1') } },
  },
  components: { schemas: {
    PublicLink: obj({ collection: choice(models), pathname: internalPath, title: str }),
    RichNode: { type: 'object', properties: { type: choice(['root', 'paragraph', 'heading', 'quote', 'list', 'listitem', 'linebreak', 'span', 'text', 'link']), children: arr(rich), text: str, format: { type: 'number' }, tag: str, pathname: internalPath, listType: str, start: { type: 'number' }, value: { type: 'number' }, checked: { type: 'boolean' } }, required: ['type'], additionalProperties: false,
      allOf: [{ if: { properties: { type: { const: 'text' } }, required: ['type'] }, then: { required: ['text'], not: { required: ['children'] } } }, { if: { properties: { type: { const: 'link' } }, required: ['type'] }, then: { required: ['pathname', 'children'] } }],
      description: 'Reduced Lexical node. Server also limits depth to 30 and nodes to 5000.' },
    ProseSection: obj({ type: { const: 'prose' }, heading: str, body: rich }),
    SelectionSection: obj({ type: { const: 'selection' }, heading: str, items: arr(link) }),
    PublicImage: obj({ title: str, alt: str, urls: obj({ original: imageUrl, card: imageUrl, hero: imageUrl }) }),
    GovernedImageSection: obj({ type: { const: 'governed-image' }, heading: str, image }),
    HeroSection: obj({ type: { const: 'hero' }, heading: str, text: str, image }, ['type', 'heading', 'image']),
    CtaSection: obj({ type: { const: 'cta' }, heading: str, text: str, label: str, target: link }, ['type', 'heading', 'label', 'target']),
    GallerySection: obj({ type: { const: 'gallery' }, heading: str, items: arr(obj({ image, caption: str }, ['image']), galleryItems) }),
    ...Object.fromEntries(models.map(model => [`Content${model[0].toUpperCase()}${model.slice(1)}`, obj({ ...common, collection: { const: model }, details: details[model] })])),
    PublicContentV1: { oneOf: models.map(model => ref(`Content${model[0].toUpperCase()}${model.slice(1)}`)) },
    ContentListing: listing({ schemaVersion, siteId: str, model: choice(models), page: { type: 'integer', minimum: 1, maximum: 100 }, nextPage: { oneOf: [{ type: 'integer', minimum: 2, maximum: 100 }, { type: 'null' }] }, truncated: { type: 'boolean' }, items: arr(obj({ title: str, pathname: { type: 'string', maxLength: 240, pattern: '^/(?:[a-z0-9][a-z0-9_.-]*/)*$' }, summary: str }), 25) }),
    TermListing: listing({ schemaVersion, siteId: str, model: choice(['categories', 'tags']), page: { type: 'integer', minimum: 1, maximum: 100 }, nextPage: { oneOf: [{ type: 'integer', minimum: 2, maximum: 100 }, { type: 'null' }] }, truncated: { type: 'boolean' }, items: arr(obj({ title: str, slug: termSlug, parent: { oneOf: [termSlug, { type: 'null' }] } }), 25) }),
    PublicTermV1: obj({ schemaVersion, siteId: str, model: choice(['categories', 'tags']), slug: termSlug, title: str, description: str,
      indexIntent: choice(['noindex', 'index']), image: optionalImage, ancestors: arr(obj({ slug: termSlug, title: str }), 20),
      children: arr(obj({ slug: termSlug, title: str }), relatedTerms), childrenTruncated: truncatedChildren },
      ['schemaVersion', 'siteId', 'model', 'slug', 'title', 'indexIntent', 'image', 'ancestors', 'children', 'childrenTruncated']),
    PublicListingV1: { oneOf: [ref('ContentListing'), ref('TermListing')] },
    NavigationLink: obj({ label: str, pathname: internalPath }),
    NavigationItem: obj({ label: str, pathname: internalPath, children: arr(ref('NavigationLink'), navigationSubItems) }, ['label', 'pathname']),
    PublicSettingsV1: obj({ schemaVersion, siteId: str, title: str, tagline: str, locale: choice(['en', 'es', 'pt']), market: str, logo: optionalImage,
      contact: obj({ name: str, email: str, phone: str }, []),
      seo: obj({ title: str, description: str, indexIntent: choice(['unspecified', 'noindex']) }, []),
      mainNavigation: arr(ref('NavigationItem'), navigationItems), footerNavigation: arr(ref('NavigationItem'), navigationItems) },
      ['schemaVersion', 'siteId', 'title', 'locale', 'market', 'logo', 'mainNavigation', 'footerNavigation']),
    DeclarativeField: declarativeField,
    DeclarativeRecordItem: obj(recordItem),
    PublicRecordsV1: listing({ schemaVersion, siteId: str, type: declarativeType, page: { type: 'integer', minimum: 1, maximum: 100 }, nextPage: { oneOf: [{ type: 'integer', minimum: 2, maximum: 100 }, { type: 'null' }] }, truncated: { type: 'boolean' }, items: arr(ref('DeclarativeRecordItem'), declarativeRecordsLimit) }),
    PublicRecordV1: obj({ schemaVersion, siteId: str, type: declarativeType, ...recordItem }),
    ...Object.fromEntries(Object.entries(publicErrorsV1).map(([status, { code, message }]) => [`Error${status}`, obj({ error: obj({ code: { const: code }, message: { const: message } }) })])),
  } },
}
