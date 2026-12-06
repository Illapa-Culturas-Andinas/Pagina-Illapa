import { exact, isPublicImage, publicCollections, type PublicCollection, type PublicImage } from './public-content-v1.ts'

export const navigationItems = 100
export const navigationSubItems = 25
/** Direct child terms returned with a term. */
export const relatedTerms = 100

export const catalogModels = [...publicCollections, 'categories', 'tags'] as const
export type CatalogModel = typeof catalogModels[number]
export const isCatalogModel = (value: unknown): value is CatalogModel => catalogModels.some(model => model === value)
export const isTermSlug = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
export const isCatalogPath = (value: unknown) => typeof value === 'string' && value.length <= 240 && /^\/(?:[a-z0-9][a-z0-9_.-]*\/)*$/.test(value)
export type TermModel = 'categories' | 'tags'
type Page<K, T> = { schemaVersion: 1; siteId: string; model: K; page: number; nextPage: number | null; truncated: boolean; items: T[] }
export type PublicListingV1 = Page<PublicCollection, { title: string; pathname: string; summary: string }> |
  Page<TermModel, { title: string; slug: string; parent: string | null }>
type NavLink = { label: string; pathname: string }
type NavItem = NavLink & { children?: NavLink[] }
export type PublicSettingsV1 = { schemaVersion: 1; siteId: string; title: string; tagline?: string; locale: 'en' | 'es' | 'pt';
  market: string; logo: PublicImage | null;
  contact?: { name?: string; email?: string; phone?: string }; seo?: { title?: string; description?: string; indexIntent?: 'unspecified' | 'noindex' };
  mainNavigation: NavItem[]; footerNavigation: NavItem[] }
type TermLink = { slug: string; title: string }
/** Hub data for one published term. It does not assign the term a public URL. */
export type PublicTermV1 = { schemaVersion: 1; siteId: string; model: TermModel; slug: string; title: string; description?: string;
  indexIntent: 'noindex' | 'index'; image: PublicImage | null; ancestors: TermLink[]; children: TermLink[]; childrenTruncated: boolean }

export function isPublicListingV1(value: unknown): value is PublicListingV1 {
  if (!exact(value, ['schemaVersion', 'siteId', 'model', 'page', 'nextPage', 'truncated', 'items']) ||
    value.schemaVersion !== 1 || typeof value.siteId !== 'string' || !isCatalogModel(value.model) ||
    typeof value.page !== 'number' || !Number.isSafeInteger(value.page) || value.page < 1 || value.page > 100 ||
    typeof value.truncated !== 'boolean' || (value.truncated && (value.page !== 100 || value.nextPage !== null)) ||
    (value.nextPage !== null && (value.nextPage !== value.page + 1 || value.nextPage > 100 || value.truncated)) ||
    !Array.isArray(value.items) || value.items.length > 25) return false
  const terms = value.model === 'categories' || value.model === 'tags'
  return value.items.every(item => terms
    ? exact(item, ['title', 'slug', 'parent']) && typeof item.title === 'string' && isTermSlug(item.slug) &&
      (item.parent === null || isTermSlug(item.parent))
    : exact(item, ['title', 'pathname', 'summary']) && typeof item.title === 'string' &&
      isCatalogPath(item.pathname) && typeof item.summary === 'string')
}

export function isPublicTermV1(value: unknown): value is PublicTermV1 {
  const terms = (items: unknown, maximum: number) => Array.isArray(items) && items.length <= maximum &&
    items.every(item => exact(item, ['slug', 'title']) && isTermSlug(item.slug) && typeof item.title === 'string')
  return exact(value, ['schemaVersion', 'siteId', 'model', 'slug', 'title', 'indexIntent', 'image', 'ancestors', 'children', 'childrenTruncated'], ['description']) &&
    value.schemaVersion === 1 && typeof value.siteId === 'string' && (value.model === 'categories' || value.model === 'tags') &&
    isTermSlug(value.slug) && typeof value.title === 'string' &&
    (value.description === undefined || typeof value.description === 'string') &&
    (value.indexIntent === 'noindex' || value.indexIntent === 'index') &&
    (value.image === null || isPublicImage(value.image)) && terms(value.ancestors, 20) &&
    terms(value.children, relatedTerms) && typeof value.childrenTruncated === 'boolean'
}

export function isPublicSettingsV1(value: unknown): value is PublicSettingsV1 {
  const navLink = (item: unknown, optional: string[] = []): item is Record<string, unknown> =>
    exact(item, ['label', 'pathname'], optional) && typeof item.label === 'string' && isCatalogPath(item.pathname)
  const nav = (v: unknown) => Array.isArray(v) && v.length <= navigationItems && v.every(item =>
    navLink(item, ['children']) && (item.children === undefined || Array.isArray(item.children) &&
      item.children.length <= navigationSubItems && item.children.every(child => navLink(child))))
  return exact(value, ['schemaVersion', 'siteId', 'title', 'locale', 'market', 'logo', 'mainNavigation', 'footerNavigation'], ['tagline', 'contact', 'seo']) &&
    value.schemaVersion === 1 && typeof value.siteId === 'string' && typeof value.title === 'string' &&
    (value.tagline === undefined || typeof value.tagline === 'string') &&
    ['en', 'es', 'pt'].includes(value.locale as string) && typeof value.market === 'string' &&
    (value.logo === null || isPublicImage(value.logo)) &&
    (value.contact === undefined || exact(value.contact, [], ['name', 'email', 'phone']) &&
      Object.values(value.contact).every(item => item === undefined || typeof item === 'string')) &&
    (value.seo === undefined || exact(value.seo, [], ['title', 'description', 'indexIntent']) &&
      (value.seo.title === undefined || typeof value.seo.title === 'string') &&
      (value.seo.description === undefined || typeof value.seo.description === 'string') &&
      (value.seo.indexIntent === undefined || value.seo.indexIntent === 'unspecified' || value.seo.indexIntent === 'noindex')) &&
    nav(value.mainNavigation) && nav(value.footerNavigation)
}
