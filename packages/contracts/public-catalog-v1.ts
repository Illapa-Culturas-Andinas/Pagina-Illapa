import { exact, publicCollections, type PublicCollection } from './public-content-v1.ts'

export const catalogModels = [...publicCollections, 'categories', 'tags'] as const
export type CatalogModel = typeof catalogModels[number]
export const isCatalogModel = (value: unknown): value is CatalogModel => catalogModels.some(model => model === value)
export const isTermSlug = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
const isPath = (value: unknown) => typeof value === 'string' && value.length <= 240 && /^\/(?:[a-z0-9][a-z0-9_.-]*\/)*$/.test(value)
export type TermModel = 'categories' | 'tags'
type Page<K, T> = { schemaVersion: 1; siteId: string; model: K; page: number; nextPage: number | null; truncated: boolean; items: T[] }
export type PublicListingV1 = Page<PublicCollection, { title: string; pathname: string; summary: string }> |
  Page<TermModel, { title: string; slug: string }>
type NavLink = { label: string; pathname: string }
export type PublicSettingsV1 = { schemaVersion: 1; siteId: string; title: string; tagline?: string; mainNavigation: NavLink[]; footerNavigation: NavLink[] }

export function isPublicListingV1(value: unknown): value is PublicListingV1 {
  if (!exact(value, ['schemaVersion', 'siteId', 'model', 'page', 'nextPage', 'truncated', 'items']) ||
    value.schemaVersion !== 1 || typeof value.siteId !== 'string' || !isCatalogModel(value.model) ||
    typeof value.page !== 'number' || !Number.isSafeInteger(value.page) || value.page < 1 || value.page > 100 ||
    typeof value.truncated !== 'boolean' || (value.truncated && (value.page !== 100 || value.nextPage !== null)) ||
    (value.nextPage !== null && (value.nextPage !== value.page + 1 || value.truncated)) ||
    !Array.isArray(value.items) || value.items.length > 25) return false
  const terms = value.model === 'categories' || value.model === 'tags'
  return value.items.every(item => terms
    ? exact(item, ['title', 'slug']) && typeof item.title === 'string' && isTermSlug(item.slug)
    : exact(item, ['title', 'pathname', 'summary']) && typeof item.title === 'string' &&
      isPath(item.pathname) && typeof item.summary === 'string')
}

export function isPublicSettingsV1(value: unknown): value is PublicSettingsV1 {
  const nav = (v: unknown) => Array.isArray(v) && v.length <= 100 && v.every(item =>
    exact(item, ['label', 'pathname']) && typeof item.label === 'string' && isPath(item.pathname))
  return exact(value, ['schemaVersion', 'siteId', 'title', 'mainNavigation', 'footerNavigation'], ['tagline']) &&
    value.schemaVersion === 1 && typeof value.siteId === 'string' && typeof value.title === 'string' &&
    (value.tagline === undefined || typeof value.tagline === 'string') && nav(value.mainNavigation) && nav(value.footerNavigation)
}
