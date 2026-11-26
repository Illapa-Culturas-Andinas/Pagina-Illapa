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
export type PublicSettingsV1 = { schemaVersion: 1; siteId: string; title: string; tagline?: string; locale?: 'en' | 'es' | 'pt';
  contact?: { name?: string; email?: string; phone?: string }; seo?: { title?: string; description?: string; indexIntent?: 'unspecified' | 'noindex' };
  mainNavigation: NavLink[]; footerNavigation: NavLink[] }

export function isPublicListingV1(value: unknown): value is PublicListingV1 {
  if (!exact(value, ['schemaVersion', 'siteId', 'model', 'page', 'nextPage', 'truncated', 'items']) ||
    value.schemaVersion !== 1 || typeof value.siteId !== 'string' || !isCatalogModel(value.model) ||
    typeof value.page !== 'number' || !Number.isSafeInteger(value.page) || value.page < 1 || value.page > 100 ||
    typeof value.truncated !== 'boolean' || (value.truncated && (value.page !== 100 || value.nextPage !== null)) ||
    (value.nextPage !== null && (value.nextPage !== value.page + 1 || value.nextPage > 100 || value.truncated)) ||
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
  return exact(value, ['schemaVersion', 'siteId', 'title', 'mainNavigation', 'footerNavigation'], ['tagline', 'locale', 'contact', 'seo']) &&
    value.schemaVersion === 1 && typeof value.siteId === 'string' && typeof value.title === 'string' &&
    (value.tagline === undefined || typeof value.tagline === 'string') &&
    (value.locale === undefined || ['en', 'es', 'pt'].includes(value.locale as string)) &&
    (value.contact === undefined || exact(value.contact, [], ['name', 'email', 'phone']) &&
      Object.values(value.contact).every(item => item === undefined || typeof item === 'string')) &&
    (value.seo === undefined || exact(value.seo, [], ['title', 'description', 'indexIntent']) &&
      (value.seo.title === undefined || typeof value.seo.title === 'string') &&
      (value.seo.description === undefined || typeof value.seo.description === 'string') &&
      (value.seo.indexIntent === undefined || value.seo.indexIntent === 'unspecified' || value.seo.indexIntent === 'noindex')) &&
    nav(value.mainNavigation) && nav(value.footerNavigation)
}
