
import { componentSchemaVersions, componentTypes, validateExternalLink, type ComponentType } from './components-v1.ts'
import { isExternalPublicImageV2, isPublicPageV2, type PublicComponentV2, type PublicImage, type PublicLinkV2, type PublicPageV2 } from './public-page-v2.ts'
import { normalizePublicPathname } from './public-pathname-v1.ts'

export const publicRouteV2Path = '/public/v2/route'
export const publicCategoriesV2Path = '/public/v2/categories'
export const publicListingV2Path = '/public/v2/listing'
export const publicComponentsV2Path = '/public/v2/components'
export const categoryDepthLimit = 4
export const categoryCountLimit = 1000
export const listingDefaultLimit = 10
export const listingMaxLimit = 25
export const listingCursorPattern = '^[A-Za-z0-9_-]{2,320}\\.[A-Za-z0-9_-]{43}$'

export type PublicSeoV2 = PublicPageV2['seo']
export type PublicCategoryRouteV2 = Omit<PublicPageV2, 'kind' | 'composition'> & {
  kind: 'category'
  listing: { category: string }
}
export type PublicRouteV2 = PublicPageV2 | PublicCategoryRouteV2
export type PublicCategoryV2 = PublicLinkV2 & { children: PublicCategoryV2[] }
export type PublicCategoriesV2 = { schemaVersion: 2; siteId: string; categories: PublicCategoryV2[] }
export type PublicListingItemV2 = PublicLinkV2 & { summary: string; seo: PublicSeoV2; image: PublicImage | null }
export type PublicListingV2 = {
  schemaVersion: 2
  siteId: string
  category: string
  items: PublicListingItemV2[]
  hasMore: boolean
  nextCursor: string | null
}
export type PublicComponentsV2 = {
  schemaVersion: 2
  components: { type: ComponentType; versions: number[] }[]
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const keys = (value: Record<string, unknown>, allowed: readonly string[]) => Object.keys(value).every(key => allowed.includes(key))
const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max
export const isSiteIdV2 = (value: unknown): value is string =>
  text(value, 64) && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value)
export const isCanonicalPathV2 = (value: unknown): value is string =>
  typeof value === 'string' && normalizePublicPathname(value) === value
export const isListingCursorV2 = (value: unknown): value is string => typeof value === 'string' && new RegExp(listingCursorPattern).test(value)

const seo = (value: unknown) => object(value) && keys(value, ['title', 'description', 'indexIntent']) &&
  text(value.title, 500) && text(value.description, 4000) && (value.indexIntent === 'index' || value.indexIntent === 'noindex')
const link = (value: unknown): value is PublicLinkV2 => object(value) && keys(value, ['pathname', 'title']) &&
  isCanonicalPathV2(value.pathname) && text(value.title, 500)

function governedImage(value: unknown, siteId: string, pathname: string) {
  if (!object(value) || !keys(value, ['title', 'alt', 'urls']) || !text(value.title, 20000) || !text(value.alt, 20000) ||
    !object(value.urls) || !keys(value.urls, ['original', 'card', 'hero'])) return false
  const urls = value.urls
  return ['original', 'card', 'hero'].every(variant => {
    const url = urls[variant]
    if (!text(url, 2000) || !url.startsWith('/public/v1/image?')) return false
    const params = new URLSearchParams(url.slice('/public/v1/image?'.length))
    return [...params.keys()].every(key => ['siteId', 'pathname', 'section', 'item', 'variant', 'generation'].includes(key) && params.getAll(key).length === 1) &&
      params.get('siteId') === siteId && params.get('pathname') === pathname && params.get('variant') === variant &&
      /^(?:0|[1-9]\d?)$/.test(params.get('section') ?? '') && /^[a-f0-9]{32}$/.test(params.get('generation') ?? '') &&
      (!params.has('item') || /^(?:[0-9]|1\d|2[0-3])$/.test(params.get('item') ?? ''))
  })
}

const componentKeys: Record<PublicComponentV2['type'], readonly string[]> = {
  heading: ['level', 'text'], 'rich-text': ['body'], faq: ['items'], image: ['heading', 'image'], video: ['provider', 'videoId', 'title'],
  gallery: ['heading', 'items'], list: ['style', 'items'], links: ['items'], itinerary: ['stages'],
  table: ['caption', 'columns', 'rows'], cta: ['heading', 'text', 'label', 'target'],
  'related-content': ['heading', 'items'], hero: ['heading', 'text', 'image'],
}
const richTypes = ['root', 'paragraph', 'heading', 'quote', 'list', 'listitem', 'linebreak', 'span', 'text', 'link']
function publicRichNode(value: unknown, depth = 0, budget = { nodes: 0 }): boolean {
  return depth < 30 && ++budget.nodes <= 5000 && object(value) &&
    keys(value, ['type', 'children', 'text', 'format', 'tag', 'pathname', 'listType', 'start', 'value', 'checked']) &&
    typeof value.type === 'string' && richTypes.includes(value.type) &&
    (value.pathname === undefined || isCanonicalPathV2(value.pathname)) &&
    (value.text === undefined || text(value.text, 50000)) &&
    (value.children === undefined || Array.isArray(value.children) && value.children.every(node => publicRichNode(node, depth + 1, budget)))
}

function componentFields(value: PublicComponentV2, siteId: string, pathname: string) {
  if (!object(value) || !keys(value, ['type', 'instance', ...componentKeys[value.type]])) return false
  switch (value.type) {
    case 'rich-text': return publicRichNode(value.body)
    case 'hero': return governedImage(value.image, siteId, pathname)
    case 'image': return isExternalPublicImageV2(value.image) || governedImage(value.image, siteId, pathname)
    case 'gallery': return value.items.every(item => keys(item, ['image', 'caption']) && governedImage(item.image, siteId, pathname))
    case 'faq': return value.items.every(item => keys(item, ['question', 'answer']))
    case 'itinerary': return value.stages.every(item => keys(item, ['day', 'title', 'description']))
    case 'cta': return link(value.target)
    case 'related-content': return value.items.every(link)
    case 'links': return value.items.every(item => {
      if (item.kind === 'internal') return keys(item, ['kind', 'target', 'label']) && link(item.target)
      try { return keys(item, ['kind', 'url', 'label']) && validateExternalLink(item.url) === item.url }
      catch { return false }
    })
    default: return true
  }
}

export function isPublicRouteV2(value: unknown): value is PublicRouteV2 {
  if (!object(value) || !isSiteIdV2(value.siteId) || !isCanonicalPathV2(value.pathname) || !seo(value.seo) ||
    !Array.isArray(value.breadcrumbs) || value.breadcrumbs.length > 10 || !value.breadcrumbs.every(link)) return false
  const fields = ['schemaVersion', 'kind', 'siteId', 'pathname', 'title', 'summary', 'seo', 'breadcrumbs', 'components', 'profile']
  const { siteId, pathname } = value
  const safeComponent = (component: PublicComponentV2) => componentFields(component, siteId, pathname)
  if (value.kind === 'page') return keys(value, [...fields, 'composition']) && isPublicPageV2(value) && value.components.every(safeComponent)
  return value.kind === 'category' && value.pathname !== '/' && keys(value, [...fields, 'listing']) &&
    object(value.listing) && keys(value.listing, ['category']) && value.listing.category === value.pathname &&
    isPublicPageV2({ ...value, kind: 'page' }) && (value.components as PublicComponentV2[]).every(safeComponent)
}

export function isPublicCategoriesV2(value: unknown): value is PublicCategoriesV2 {
  if (!object(value) || !keys(value, ['schemaVersion', 'siteId', 'categories']) || value.schemaVersion !== 2 || !isSiteIdV2(value.siteId)) return false
  const seen = new Set<string>()
  function children(nodes: unknown, parent: string, depth: number): boolean {
    return Array.isArray(nodes) && nodes.length <= categoryCountLimit && nodes.every(node => {
      if (depth > categoryDepthLimit || seen.size >= categoryCountLimit || !object(node) || !keys(node, ['pathname', 'title', 'children']) ||
        !isCanonicalPathV2(node.pathname) || !text(node.title, 500) || !node.pathname.startsWith(parent) ||
        !/^[a-z0-9][a-z0-9-]*\/$/.test(node.pathname.slice(parent.length)) || seen.has(node.pathname)) return false
      seen.add(node.pathname)
      return children(node.children, node.pathname, depth + 1)
    })
  }
  return children(value.categories, '/', 1)
}

export function isPublicListingV2(value: unknown): value is PublicListingV2 {
  if (!object(value) || !keys(value, ['schemaVersion', 'siteId', 'category', 'items', 'hasMore', 'nextCursor']) || value.schemaVersion !== 2 ||
    !isSiteIdV2(value.siteId) || !isCanonicalPathV2(value.category) || value.category === '/' ||
    !(value.hasMore === true ? isListingCursorV2(value.nextCursor) : value.hasMore === false && value.nextCursor === null) ||
    !Array.isArray(value.items) || value.items.length > listingMaxLimit || (value.hasMore && !value.items.length)) return false
  const siteId = value.siteId
  let previous = ''
  return value.items.every(item => {
    if (!object(item) || !keys(item, ['pathname', 'title', 'summary', 'seo', 'image']) || !isCanonicalPathV2(item.pathname) ||
      item.pathname <= previous || !text(item.title, 500) || !text(item.summary, 4000) || !seo(item.seo) ||
      !(item.image === null || governedImage(item.image, siteId, item.pathname))) return false
    previous = item.pathname
    return true
  })
}

export function isPublicComponentsV2(value: unknown): value is PublicComponentsV2 {
  return object(value) && keys(value, ['schemaVersion', 'components']) && value.schemaVersion === 2 &&
    Array.isArray(value.components) && value.components.length === componentTypes.length && value.components.every((entry, index) => {
      const type = componentTypes[index]
      return object(entry) && keys(entry, ['type', 'versions']) && entry.type === type && Array.isArray(entry.versions) &&
        entry.versions.length === componentSchemaVersions[type] && entry.versions.every((version, at) => version === at + 1)
    })
}
