// Source of truth for the versioned OpenAPI artifact. Run `pnpm openapi:generate`.
import { sourceURLPattern } from './public-content-v1.ts'
const ref = name => ({ $ref: `#/components/schemas/${name}` })
const str = { type: 'string' }
const internalPath = { type: 'string', maxLength: 240, pattern: '^/(?:[a-z0-9][a-z0-9_.-]*/)*$' }
const httpUrl = { type: 'string', pattern: sourceURLPattern, description: 'Absolute HTTP(S) URL with a host and no credentials.' }
const int = { type: 'integer' }
const obj = (properties, required = Object.keys(properties), extra = false) => ({ type: 'object', properties, required, additionalProperties: extra })
const listing = properties => ({ ...obj(properties), allOf: [{ if: { properties: { truncated: { const: true } }, required: ['truncated'] },
  then: { properties: { page: { const: 100 }, nextPage: { type: 'null' } } } }] })
const arr = (items, maxItems) => ({ type: 'array', items, ...(maxItems === undefined ? {} : { maxItems }) })
const choice = values => ({ type: 'string', enum: values })
const link = ref('PublicLink')
const rich = ref('RichNode')
const models = ['tours', 'destinations', 'experiences', 'articles', 'pages']
const schemaVersion = { const: 1 }
const details = {
  tours: obj({ durationDays: { type: 'number' }, difficulty: choice(['easy', 'moderate', 'challenging', 'expert']), itinerary: arr(obj({ stage: { type: 'number' }, title: str, description: rich })), inclusions: arr(str), exclusions: arr(str), faq: arr(obj({ question: str, answer: str })) }, ['durationDays', 'itinerary', 'inclusions', 'exclusions', 'faq']),
  destinations: obj({ geographicDescription: str, parent: { oneOf: [link, { type: 'null' }] } }),
  experiences: obj({ activityIdentity: str }),
  articles: obj({ primaryTopic: str, searchIntent: str, authorName: str, editorialKind: choice(['guide', 'pillar', 'cluster', 'comparison']), sources: arr(obj({ label: str, url: httpUrl, consultedAt: str })), reviewedAt: str, contentUpdatedAt: str }, ['primaryTopic', 'searchIntent', 'authorName', 'editorialKind', 'sources']),
  pages: obj({ pageKind: choice(['home', 'institutional', 'commercial-hub', 'library']), sections: arr({ oneOf: [ref('ProseSection'), ref('SelectionSection'), ref('GovernedImageSection')] }) }),
}
const common = { schemaVersion, siteId: str, pathname: internalPath, title: str, summary: str, body: rich,
  seo: obj({ title: str, description: str, indexIntent: choice(['noindex', 'index']), openGraphTitle: str, openGraphDescription: str }, ['title', 'description', 'indexIntent']),
  breadcrumbs: arr(obj({ pathname: internalPath, title: str })),
  contextualLinks: arr(obj({ label: str, target: link })),
  related: { type: 'object', properties: Object.fromEntries(models.map(model => [model, arr(link)])), additionalProperties: false },
  highlights: arr(obj({ target: link, caption: str }, ['target'])),
}
const siteId = { name: 'siteId', in: 'query', required: true, schema: { type: 'string', pattern: '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$', maxLength: 64 } }
const pathname = { name: 'pathname', in: 'query', required: true, description: 'ASCII route; server normalizes case, underscores, repeated separators and trailing slash. Reserved segments are rejected.', schema: { type: 'string', minLength: 1, maxLength: 240, pattern: '^/' } }
const parameter = (name, schema, required = false, description) => ({ name, in: 'query', required, schema, ...(description ? { description } : {}) })
const responseHeaders = {
  'Cache-Control': { description: 'Always private, no-store, max-age=0', required: true, schema: { const: 'private, no-store, max-age=0' } },
  'X-Robots-Tag': { description: 'Always noindex, nofollow', required: true, schema: { const: 'noindex, nofollow' } },
  'X-Content-Type-Options': { description: 'Always nosniff', required: true, schema: { const: 'nosniff' } },
}
const imageHeaders = { ...responseHeaders, 'Content-Security-Policy': { description: 'Sandbox', schema: { const: "default-src 'none'; sandbox" } }, 'Content-Type': { description: 'WebP response header, including empty error responses', schema: { const: 'image/webp' } } }
const json = name => ({ 'application/json': { schema: ref(name) } })
const success = name => ({ description: 'Published public projection', headers: responseHeaders, content: json(name) })
const error = (status, image = false) => ({ description: { 400: 'Invalid request', 404: 'Content unavailable', 503: 'Service unavailable' }[status], headers: image ? imageHeaders : responseHeaders,
  ...(image ? {} : { content: { 'application/json': { schema: ref(`Error${status}`) } } }) })
const responses = (name, image = false) => ({ '200': image ? { description: 'Approved WebP bytes', headers: { ...imageHeaders, 'Content-Length': { description: 'Byte length', schema: { type: 'string', pattern: '^[0-9]+$' } } }, content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } } } : success(name), '400': error(400, image), '404': error(404, image), '503': error(503, image) })
const imageParams = [siteId, pathname, parameter('section', { type: 'integer', minimum: 0, maximum: 99 }, true), parameter('variant', choice(['original', 'card', 'hero']), true), parameter('generation', { type: 'string', pattern: '^[a-f0-9]{32}$' }, true, 'Opaque approved route snapshot generation')]
const imageOp = method => ({ operationId: method === 'get' ? 'getImage' : 'headImage', summary: method === 'get' ? 'Get an approved image' : 'Inspect an approved image', parameters: imageParams, responses: method === 'get' ? responses(null, true) : Object.fromEntries(Object.entries(responses(null, true)).map(([code, value]) => [code, { ...value, content: undefined }])), description: 'Only a currently approved governed image use is available; error responses have no body.' })

export const openapi = {
  openapi: '3.1.0', info: { title: 'Illapa CMS public read API', version: '1.0.0', description: 'Candidate TER-13 contract. Only the four implemented public routes are covered.' },
  servers: [{ url: '/' }], security: [],
  paths: {
    '/public/v1/content': { get: { operationId: 'getContent', summary: 'Read published content', parameters: [siteId, pathname], responses: responses('PublicContentV1') } },
    '/public/v1/listing': { get: { operationId: 'getListing', summary: 'List published content or taxonomy terms', description: 'Content pages count effectively available documents after media withdrawal. Pages are filled up to limit when enough items remain. nextPage is set only when another available item exists inside pages 1–100. On page 100, truncated is true when more available items exist outside that window; false means the real end. Requests beyond the end return an empty items array. Term pages are ordered by slug.', parameters: [siteId, parameter('model', choice([...models, 'categories', 'tags']), true), parameter('category', { type: 'string', pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$', maxLength: 80 }, false, 'Only content models; forbidden for categories and tags'), parameter('tag', { type: 'string', pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$', maxLength: 80 }, false, 'Only content models; forbidden for categories and tags'), parameter('page', { type: 'integer', minimum: 1, maximum: 100, default: 1 }), parameter('limit', { type: 'integer', minimum: 1, maximum: 25, default: 10 })], responses: responses('PublicListingV1') } },
    '/public/v1/settings': { get: { operationId: 'getSettings', summary: 'Read published site settings', parameters: [siteId], responses: responses('PublicSettingsV1') } },
    '/public/v1/image': { get: imageOp('get'), head: imageOp('head') },
  },
  components: { schemas: {
    PublicLink: obj({ collection: choice(models), pathname: internalPath, title: str }),
    RichNode: { type: 'object', properties: { type: choice(['root', 'paragraph', 'heading', 'quote', 'list', 'listitem', 'linebreak', 'span', 'text', 'link']), children: arr(rich), text: str, format: { type: 'number' }, tag: str, pathname: internalPath, listType: str, start: { type: 'number' }, value: { type: 'number' }, checked: { type: 'boolean' } }, required: ['type'], additionalProperties: false,
      allOf: [{ if: { properties: { type: { const: 'text' } }, required: ['type'] }, then: { required: ['text'], not: { required: ['children'] } } }, { if: { properties: { type: { const: 'link' } }, required: ['type'] }, then: { required: ['pathname', 'children'] } }],
      description: 'Reduced Lexical node. Server also limits depth to 30 and nodes to 5000.' },
    ProseSection: obj({ type: { const: 'prose' }, heading: str, body: rich }),
    SelectionSection: obj({ type: { const: 'selection' }, heading: str, items: arr(link) }),
    GovernedImageSection: obj({ type: { const: 'governed-image' }, heading: str, image: obj({ title: str, alt: str, urls: obj({ original: { type: 'string', pattern: '^/public/v1/image\\?' }, card: { type: 'string', pattern: '^/public/v1/image\\?' }, hero: { type: 'string', pattern: '^/public/v1/image\\?' } }) }, ['title', 'alt']) }),
    ...Object.fromEntries(models.map(model => [`Content${model[0].toUpperCase()}${model.slice(1)}`, obj({ ...common, collection: { const: model }, details: details[model] })])),
    PublicContentV1: { oneOf: models.map(model => ref(`Content${model[0].toUpperCase()}${model.slice(1)}`)) },
    ContentListing: listing({ schemaVersion, siteId: str, model: choice(models), page: { type: 'integer', minimum: 1, maximum: 100 }, nextPage: { oneOf: [{ type: 'integer', minimum: 2, maximum: 100 }, { type: 'null' }] }, truncated: { type: 'boolean' }, items: arr(obj({ title: str, pathname: { type: 'string', maxLength: 240, pattern: '^/(?:[a-z0-9][a-z0-9_.-]*/)*$' }, summary: str }), 25) }),
    TermListing: listing({ schemaVersion, siteId: str, model: choice(['categories', 'tags']), page: { type: 'integer', minimum: 1, maximum: 100 }, nextPage: { oneOf: [{ type: 'integer', minimum: 2, maximum: 100 }, { type: 'null' }] }, truncated: { type: 'boolean' }, items: arr(obj({ title: str, slug: { type: 'string', maxLength: 80, pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$' } }), 25) }),
    PublicListingV1: { oneOf: [ref('ContentListing'), ref('TermListing')] },
    PublicSettingsV1: obj({ schemaVersion, siteId: str, title: str, tagline: str, locale: choice(['en', 'es', 'pt']),
      contact: obj({ name: str, email: str, phone: str }, []),
      seo: obj({ title: str, description: str, indexIntent: choice(['unspecified', 'noindex']) }, []),
      mainNavigation: arr(obj({ label: str, pathname: { type: 'string', maxLength: 240, pattern: '^/(?:[a-z0-9][a-z0-9_.-]*/)*$' } }), 100), footerNavigation: arr(obj({ label: str, pathname: { type: 'string', maxLength: 240, pattern: '^/(?:[a-z0-9][a-z0-9_.-]*/)*$' } }), 100) }, ['schemaVersion', 'siteId', 'title', 'mainNavigation', 'footerNavigation']),
    ...Object.fromEntries([[400, 'INVALID_REQUEST', 'Invalid request'], [404, 'NOT_FOUND', 'Content unavailable'], [503, 'UNAVAILABLE', 'Service unavailable']].map(([status, code, message]) => [`Error${status}`, obj({ error: obj({ code: { const: code }, message: { const: message } }) })])),
  } },
}
