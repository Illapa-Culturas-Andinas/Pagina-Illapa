/** ADR-007 §2.8: public page contract v2. Additive to v1, which stays frozen.
 * Pure: no Payload or server imports. Shared by the CMS (producer) and
 * apps/web (consumer); both validate with `isPublicPageV2` at runtime.
 *
 * GET /public/v2/page?siteId=<site>&pathname=<route>
 *   200 PublicPageV2 · 400/404/503 { error: { code, message } }
 */
import { imageVariants, type PublicImage, type RichNode } from './public-content-v1.ts'
import { isPublicProfileV2, type PublicProfileV2 } from './public-profile-v2.ts'
import { validateExternalLink } from './components-v1.ts'

export type { PublicImage, RichNode } from './public-content-v1.ts'

export const publicPageV2SchemaVersion = 2
export const publicPageV2Path = '/public/v2/page'
/** Maximum components of one page; the CMS refuses content that would exceed it. */
export const publicComponentsLimit = 100

export type PublicLinkV2 = { pathname: string; title: string }

export type PublicComponentV2 =
  | { type: 'heading'; level: 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'rich-text'; body: RichNode }
  | { type: 'faq'; items: { question: string; answer: string }[] }
  | { type: 'image'; heading?: string; image: PublicImage | ExternalPublicImageV2 }
  | { type: 'video'; provider: 'youtube' | 'vimeo'; videoId: string; title: string }
  | { type: 'gallery'; heading?: string; items: { image: PublicImage; caption?: string }[] }
  | { type: 'list'; style: 'bullet' | 'number'; items: string[] }
  | { type: 'links'; items: ({ kind: 'internal'; label: string; target: PublicLinkV2 } | { kind: 'external'; label: string; url: string })[] }
  | { type: 'itinerary'; stages: { day: number; title: string; description: string }[] }
  | { type: 'table'; caption: string; columns: string[]; rows: string[][] }
  | { type: 'cta'; heading: string; text?: string; label: string; target: PublicLinkV2 }
  | { type: 'related-content'; heading: string; items: PublicLinkV2[] }
  | { type: 'hero'; heading: string; text?: string; image: PublicImage }

/** TER-46/47 (additive): identity of the instance a component comes from.
 * `origin: 'template'` fills the slot `slotId` of the linked global template;
 * `origin: 'local'` belongs to the page only (free page or local extension).
 * Absent on the introduction projected from the page body. Hidden instances
 * are never part of the response. */
export type PublicComponentInstanceV2 = { id: string; origin: 'template' | 'local'; slotId?: string; schemaVersion?: number }
export type ExternalPublicImageV2 = { source: 'external'; url: string; alt: string; license: string; credit: string }

/** TER-46/47 (additive): traceability of the composition actually served: the
 * approved page revision and, for a linked page, the template publication whose
 * structure decided order and inherited composition. */
export type PublicCompositionV2 = {
  page: { id: string; version: string }
  template: { id: string; version: number; mode: 'fixed' | 'flexible' } | null
}

export type PublicPageV2 = {
  schemaVersion: 2
  kind: 'page'
  siteId: string
  pathname: string
  title: string
  summary: string
  seo: { title: string; description: string; indexIntent: 'index' | 'noindex' }
  breadcrumbs: PublicLinkV2[]
  /** In effective order: template slots and local components already combined by the CMS. */
  components: (PublicComponentV2 & { instance?: PublicComponentInstanceV2 })[]
  /** Always sent by the CMS since TER-46; optional for consumers of older responses. */
  composition?: PublicCompositionV2
  /** Always emitted by current CMS; additive for older v2 consumers. */
  profile?: PublicProfileV2
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const str = (value: unknown, max = 20000): value is string => typeof value === 'string' && value.length <= max
const opt = (value: unknown) => value === undefined || str(value)
const path = (value: unknown) => str(value, 240) && value.startsWith('/') && value.endsWith('/')
const keys = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).every(key => allowed.includes(key))
const list = <T>(value: unknown, max: number, item: (entry: unknown) => boolean): value is T[] => Array.isArray(value) && value.length <= max && value.every(item)

const link = (value: unknown) => isRecord(value) && keys(value, ['pathname', 'title']) && path(value.pathname) && str(value.title, 500)
const image = (value: unknown) => isRecord(value) && keys(value, ['title', 'alt', 'urls']) && str(value.title) && str(value.alt) &&
  isRecord(value.urls) && imageVariants.every(variant => str((value.urls as Record<string, unknown>)[variant], 2000) && ((value.urls as Record<string, string>)[variant]).startsWith('/'))
export const isExternalPublicImageV2 = (value: unknown): value is ExternalPublicImageV2 => {
  if (!isRecord(value) || !keys(value, ['source', 'url', 'alt', 'license', 'credit']) || value.source !== 'external' ||
    ![value.alt, value.license, value.credit].every(item => str(item, 500) && item.trim().length > 0)) return false
  try { return validateExternalLink(value.url) === value.url } catch { return false }
}
const rich = (value: unknown, depth = 0): boolean => depth < 30 && isRecord(value) && str(value.type, 40) &&
  (value.children === undefined || list(value.children, 1000, child => rich(child, depth + 1)))
const https = (value: unknown) => str(value, 2000) && value.startsWith('https://')

const components: Record<PublicComponentV2['type'], (value: Record<string, unknown>) => boolean> = {
  heading: v => [2, 3, 4, 5, 6].includes(v.level as number) && str(v.text, 500),
  'rich-text': v => rich(v.body),
  faq: v => list(v.items, 30, item => isRecord(item) && str(item.question, 500) && str(item.answer, 4000)),
  image: v => opt(v.heading) && (image(v.image) || isExternalPublicImageV2(v.image)),
  video: v => (v.provider === 'youtube' || v.provider === 'vimeo') && str(v.videoId, 20) && /^[A-Za-z0-9_-]+$/.test(v.videoId as string) && str(v.title, 500),
  gallery: v => opt(v.heading) && list(v.items, 24, item => isRecord(item) && image(item.image) && opt(item.caption)),
  list: v => (v.style === 'bullet' || v.style === 'number') && list(v.items, 50, item => str(item, 1000)),
  links: v => list(v.items, 30, item => isRecord(item) && str(item.label, 500) &&
    (item.kind === 'internal' ? link(item.target) : item.kind === 'external' && https(item.url))),
  itinerary: v => list(v.stages, 60, stage => isRecord(stage) && Number.isInteger(stage.day) && (stage.day as number) >= 1 && str(stage.title, 500) && str(stage.description, 4000)),
  table: v => str(v.caption, 500) && list<string>(v.columns, 8, column => str(column, 500)) &&
    list(v.rows, 60, row => list(row, (v.columns as string[]).length, cell => str(cell, 500))),
  cta: v => str(v.heading, 500) && opt(v.text) && str(v.label, 200) && link(v.target),
  'related-content': v => str(v.heading, 500) && list(v.items, 12, link),
  hero: v => str(v.heading, 500) && opt(v.text) && image(v.image),
}

const stableId = (value: unknown) => str(value, 64) && /^[A-Za-z0-9_-]+$/.test(value)
const instance = (value: unknown) => value === undefined || isRecord(value) && keys(value, ['id', 'origin', 'slotId', 'schemaVersion']) && stableId(value.id) &&
  (value.schemaVersion === undefined || value.schemaVersion === 1) &&
  (value.origin === 'template' ? stableId(value.slotId) : value.origin === 'local' && value.slotId === undefined)
const composition = (value: unknown) => value === undefined || isRecord(value) && keys(value, ['page', 'template']) &&
  isRecord(value.page) && keys(value.page, ['id', 'version']) && str(value.page.id, 32) && /^[1-9]\d*$/.test(value.page.id as string) &&
  str(value.page.version, 32) && /^[1-9]\d*$/.test(value.page.version as string) &&
  (value.template === null || isRecord(value.template) && keys(value.template, ['id', 'version', 'mode']) && str(value.template.id, 32) &&
    /^[1-9]\d*$/.test(value.template.id as string) && Number.isInteger(value.template.version) && (value.template.version as number) >= 1 &&
    (value.template.mode === 'fixed' || value.template.mode === 'flexible'))

export function isPublicComponentV2(value: unknown): value is PublicComponentV2 {
  return isRecord(value) && typeof value.type === 'string' && Object.hasOwn(components, value.type) &&
    components[value.type as PublicComponentV2['type']](value) && instance(value.instance)
}

export function isPublicPageV2(value: unknown): value is PublicPageV2 {
  return isRecord(value) && value.schemaVersion === 2 && value.kind === 'page' && str(value.siteId, 64) && path(value.pathname) &&
    str(value.title, 500) && str(value.summary, 4000) && isRecord(value.seo) &&
    str(value.seo.title, 500) && str(value.seo.description, 4000) && (value.seo.indexIntent === 'index' || value.seo.indexIntent === 'noindex') &&
    list(value.breadcrumbs, 10, link) && list(value.components, publicComponentsLimit, isPublicComponentV2) && composition(value.composition) &&
    (value.profile === undefined || isPublicProfileV2(value.profile))
}
