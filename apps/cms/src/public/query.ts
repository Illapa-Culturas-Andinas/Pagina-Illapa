import { publicSettingsImageV2Path } from '../../../../packages/contracts/public-settings-v2.ts'
import { normalizePathname } from '../routing/pathname.ts'
import { isCatalogModel, isTermSlug, type TermModel } from './catalog-contract.ts'
import { galleryItems, imageVariants, type ImageVariant } from './contract.ts'
import { declarativeRecordsLimit, isDeclarativeRecordId, isDeclarativeType } from './declarative-contract.ts'

export class PublicReadError extends Error {
  status: 400 | 404 | 503
  constructor(status: 400 | 404 | 503) { super(status === 400 ? 'Invalid request' : status === 404 ? 'Content unavailable' : 'Service unavailable'); this.status = status }
}
const sitePattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

export function authorizedSite(params: URLSearchParams, allowed: string) {
  const siteId = params.get('siteId') ?? ''
  if (params.getAll('siteId').length !== 1 || !sitePattern.test(siteId) || siteId.length > 64) throw new PublicReadError(400)
  if (!allowed) throw new PublicReadError(503)
  if (!allowed.split(',').map(value => value.trim()).includes(siteId)) throw new PublicReadError(404)
  return siteId
}

export function closedParams(url: string, keys: string[]) {
  const params = new URL(url).searchParams
  for (const key of params.keys()) {
    if (!keys.includes(key) || params.getAll(key).length > 1) throw new PublicReadError(400)
  }
  return params
}

export function parseSettingsQuery(url: string, allowed: string) {
  return authorizedSite(closedParams(url, ['siteId']), allowed)
}

export function parseListingQuery(url: string, allowed: string) {
  const params = closedParams(url, ['siteId', 'model', 'category', 'tag', 'related', 'page', 'limit'])
  const model = params.get('model'), category = params.get('category'), tag = params.get('tag')
  const rawRelated = params.get('related')
  if (!isCatalogModel(model) || (category !== null && !isTermSlug(category)) || (tag !== null && !isTermSlug(tag)) ||
    ((model === 'categories' || model === 'tags') && (tag !== null || category !== null || rawRelated !== null))) throw new PublicReadError(400)
  const related = rawRelated === null ? null : pathnameValue(rawRelated)
  const number = (key: string, fallback: number, max: number) => {
    const raw = params.get(key)
    if (raw === null) return fallback
    if (!/^[1-9]\d*$/.test(raw) || Number(raw) > max) throw new PublicReadError(400)
    return Number(raw)
  }
  return { siteId: authorizedSite(params, allowed), model, category, tag, related, page: number('page', 1, 100), limit: number('limit', 10, 25) }
}

export function pathnameValue(raw: string) {
  try { return normalizePathname(raw) } catch { throw new PublicReadError(400) }
}

function pageNumber(params: URLSearchParams, key: string, fallback: number, max: number) {
  const raw = params.get(key)
  if (raw === null) return fallback
  if (!/^[1-9]\d*$/.test(raw) || Number(raw) > max) throw new PublicReadError(400)
  return Number(raw)
}

/** Published records of one exposed declarative type (TER-42). */
export function parseRecordsQuery(url: string, allowed: string) {
  const params = closedParams(url, ['siteId', 'type', 'page', 'limit'])
  const type = params.get('type')
  if (!isDeclarativeType(type)) throw new PublicReadError(400)
  return { siteId: authorizedSite(params, allowed), type, page: pageNumber(params, 'page', 1, 100), limit: pageNumber(params, 'limit', 10, declarativeRecordsLimit) }
}

export function parseRecordQuery(url: string, allowed: string) {
  const params = closedParams(url, ['siteId', 'type', 'id'])
  const type = params.get('type'), id = params.get('id')
  if (!isDeclarativeType(type) || !isDeclarativeRecordId(id)) throw new PublicReadError(400)
  return { siteId: authorizedSite(params, allowed), type, id: Number(id) }
}

export function parseTermQuery(url: string, allowed: string): { siteId: string; model: TermModel; slug: string } {
  const params = closedParams(url, ['siteId', 'model', 'slug'])
  const model = params.get('model'), slug = params.get('slug')
  if (model !== 'categories' && model !== 'tags' || !isTermSlug(slug)) throw new PublicReadError(400)
  return { siteId: authorizedSite(params, allowed), model, slug }
}

export function parsePublicQuery(url: string, allowed: string): { siteId: string; pathname: string } {
  const params = new URL(url).searchParams
  if ([...params.keys()].some(key => !['siteId', 'pathname'].includes(key)) || params.getAll('siteId').length !== 1 || params.getAll('pathname').length !== 1) throw new PublicReadError(400)
  return { siteId: authorizedSite(params, allowed), pathname: pathnameValue(params.get('pathname')!) }
}

/** A use of one image inside a published snapshot. */
export type ImageTarget =
  | { pathname: string; section: number; item?: number }
  | { pathname: string; slot: 'hero' | 'social' }
  | { pathname: string; slot: 'gallery'; item: number }
  | { brand: 'logo' }
  | { brand: 'favicon' }
  | { model: TermModel; term: string }
export type ImageQuery = ImageTarget & { siteId: string; variant: ImageVariant; generation: string }

const imageKeys = ['siteId', 'pathname', 'section', 'slot', 'item', 'brand', 'model', 'term', 'variant', 'generation'] as const

/** Canonical URL: the projection emits it and the image route compares it. */
export function publicImageURL(query: ImageQuery): string {
  const values = query as Record<string, unknown>
  const path = 'brand' in query && query.brand === 'favicon' ? publicSettingsImageV2Path : '/public/v1/image'
  return path + '?' + new URLSearchParams(imageKeys.flatMap(key =>
    values[key] === undefined ? [] : [[key, String(values[key])]])).toString()
}

function imageVariant(params: URLSearchParams) {
  const variant = params.get('variant') as ImageVariant
  const generation = params.get('generation') ?? ''
  if (!imageVariants.includes(variant) || !/^[a-f0-9]{32}$/.test(generation)) throw new PublicReadError(400)
  return { variant, generation }
}

export function parseSettingsImageQuery(url: string, allowed: string): ImageQuery {
  const params = closedParams(url, ['siteId', 'variant', 'generation', 'brand'])
  if (params.get('brand') !== 'favicon') throw new PublicReadError(400)
  const variant = imageVariant(params)
  return { brand: 'favicon', siteId: authorizedSite(params, allowed), ...variant }
}

export function parseImageQuery(url: string, allowed: string): ImageQuery {
  const params = closedParams(url, [...imageKeys])
  const { variant, generation } = imageVariant(params)
  const only = (...keys: string[]) => {
    if ([...params.keys()].some(key => !['siteId', 'variant', 'generation', ...keys].includes(key))) throw new PublicReadError(400)
  }
  const index = (key: string, max: number) => {
    const raw = params.get(key) ?? ''
    if (!/^(0|[1-9][0-9]?)$/.test(raw) || Number(raw) > max) throw new PublicReadError(400)
    return Number(raw)
  }
  let target: ImageTarget
  if (params.has('brand')) {
    only('brand')
    if (params.get('brand') !== 'logo') throw new PublicReadError(400)
    target = { brand: 'logo' }
  } else if (params.has('model') || params.has('term')) {
    only('model', 'term')
    const model = params.get('model'), term = params.get('term')
    if (model !== 'categories' && model !== 'tags' || !isTermSlug(term)) throw new PublicReadError(400)
    target = { model, term }
  } else {
    const raw = params.get('pathname')
    if (raw === null || params.has('section') === params.has('slot')) throw new PublicReadError(400)
    const pathname = pathnameValue(raw)
    const slot = params.get('slot')
    if (slot === null) {
      only('pathname', 'section', 'item')
      target = { pathname, section: index('section', 99), ...(params.has('item') ? { item: index('item', galleryItems - 1) } : {}) }
    } else if (slot === 'gallery') {
      only('pathname', 'slot', 'item')
      target = { pathname, slot, item: index('item', 99) }
    } else {
      only('pathname', 'slot')
      if (slot !== 'hero' && slot !== 'social') throw new PublicReadError(400)
      target = { pathname, slot }
    }
  }
  return { ...target, siteId: authorizedSite(params, allowed), variant, generation }
}
