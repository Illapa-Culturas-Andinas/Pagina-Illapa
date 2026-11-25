import { normalizePathname } from '../routing/pathname.ts'
import { isCatalogModel, isTermSlug } from './catalog-contract.ts'

export class PublicReadError extends Error {
  status: 400 | 404 | 503
  constructor(status: 400 | 404 | 503) { super(status === 400 ? 'Invalid request' : status === 404 ? 'Content unavailable' : 'Service unavailable'); this.status = status }
}
const sitePattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

function authorizedSite(params: URLSearchParams, allowed: string) {
  const siteId = params.get('siteId') ?? ''
  if (params.getAll('siteId').length !== 1 || !sitePattern.test(siteId) || siteId.length > 64) throw new PublicReadError(400)
  if (!allowed) throw new PublicReadError(503)
  if (!allowed.split(',').map(value => value.trim()).includes(siteId)) throw new PublicReadError(404)
  return siteId
}

function closedParams(url: string, keys: string[]) {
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
  const params = closedParams(url, ['siteId', 'model', 'category', 'tag', 'page', 'limit'])
  const model = params.get('model'), category = params.get('category'), tag = params.get('tag')
  if (!isCatalogModel(model) || (category !== null && !isTermSlug(category)) || (tag !== null && !isTermSlug(tag)) ||
    ((model === 'categories' || model === 'tags') && (tag || category))) throw new PublicReadError(400)
  const number = (key: string, fallback: number, max: number) => {
    const raw = params.get(key)
    if (raw === null) return fallback
    if (!/^[1-9]\d*$/.test(raw) || Number(raw) > max) throw new PublicReadError(400)
    return Number(raw)
  }
  return { siteId: authorizedSite(params, allowed), model, category, tag, page: number('page', 1, 100), limit: number('limit', 10, 25) }
}

export function parsePublicQuery(url: string, allowed: string): { siteId: string; pathname: string } {
  const params = new URL(url).searchParams
  if ([...params.keys()].some(key => !['siteId', 'pathname'].includes(key)) || params.getAll('siteId').length !== 1 || params.getAll('pathname').length !== 1) throw new PublicReadError(400)
  const raw = params.get('pathname')!
  let pathname: string
  try { pathname = normalizePathname(raw) } catch { throw new PublicReadError(400) }
  return { siteId: authorizedSite(params, allowed), pathname }
}

export function parseImageQuery(url: string, allowed: string): { siteId: string; pathname: string; section: number; variant: 'original' | 'card' | 'hero'; generation: string } {
  const params = closedParams(url, ['siteId', 'pathname', 'section', 'variant', 'generation'])
  if (params.getAll('pathname').length !== 1 || params.getAll('section').length !== 1 ||
    params.getAll('variant').length !== 1 || params.getAll('generation').length !== 1) throw new PublicReadError(400)
  let pathname: string
  try { pathname = normalizePathname(params.get('pathname')!) } catch { throw new PublicReadError(400) }
  const raw = params.get('section')!
  if (!/^(0|[1-9][0-9]?)$/.test(raw)) throw new PublicReadError(400)
  const variant = params.get('variant')
  if (variant !== 'original' && variant !== 'card' && variant !== 'hero') throw new PublicReadError(400)
  const generation = params.get('generation')!
  if (!/^[a-f0-9]{32}$/.test(generation)) throw new PublicReadError(400)
  return { siteId: authorizedSite(params, allowed), pathname, section: Number(raw), variant, generation }
}
