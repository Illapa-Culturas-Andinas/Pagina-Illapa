/** Public wire contract. This module has no Payload or server imports. */
export const publicCollections = ['tours', 'destinations', 'experiences', 'articles', 'pages'] as const
export type PublicCollection = typeof publicCollections[number]
export type PublicLink = { collection: PublicCollection; pathname: string; title: string }
export type RichNode = { type: 'root' | 'paragraph' | 'heading' | 'quote' | 'list' | 'listitem' | 'linebreak' | 'span' | 'text' | 'link'; children?: RichNode[]; text?: string; format?: number; tag?: string; pathname?: string; listType?: string; start?: number; value?: number; checked?: boolean }
export const imageVariants = ['original', 'card', 'hero'] as const
export type ImageVariant = typeof imageVariants[number]
/** Images per gallery block. */
export const galleryItems = 24
/** Direct descendants returned with a hierarchical document. */
export const relatedLinks = 100
/** Blocks of one Page. */
export const pageSectionsLimit = 100
/** Relative URLs that stay valid only while the approved use remains published. */
export type PublicImage = { title: string; alt: string; urls: Record<ImageVariant, string> }
export type PublicSection =
  | { type: 'prose'; heading: string; body: RichNode }
  | { type: 'selection'; heading: string; items: PublicLink[] }
  | { type: 'governed-image'; heading: string; image: PublicImage }
  | { type: 'hero'; heading: string; text?: string; image: PublicImage }
  | { type: 'cta'; heading: string; text?: string; label: string; target: PublicLink }
  | { type: 'gallery'; heading: string; items: { image: PublicImage; caption?: string }[] }
export type PublicDetails = {
  tours: { durationDays: number; difficulty?: 'easy' | 'moderate' | 'challenging' | 'expert'; itinerary: { stage: number; title: string; description: RichNode }[]; inclusions: string[]; exclusions: string[]; faq: { question: string; answer: string }[]; cta?: { label: string } }
  destinations: { geographicDescription: string; parent: PublicLink | null; children: PublicLink[]; childrenTruncated: boolean }
  experiences: { activityIdentity: string }
  articles: { primaryTopic: string; searchIntent: string; authorName: string; editorialKind: 'guide' | 'pillar' | 'cluster' | 'comparison'; sources: { label: string; url: string; consultedAt: string }[]; reviewedAt?: string; contentUpdatedAt?: string }
  pages: { pageKind: 'home' | 'institutional' | 'commercial-hub' | 'library'; sections: PublicSection[] }
}
type Common = {
  schemaVersion: 1; siteId: string; pathname: string; title: string; summary: string; body: RichNode
  media: { hero: PublicImage | null; social: PublicImage | null; gallery: PublicImage[] }
  seo: { title: string; description: string; indexIntent: 'noindex' | 'index'; openGraphTitle?: string; openGraphDescription?: string }
  breadcrumbs: { pathname: string; title: string }[]
  contextualLinks: { label: string; target: PublicLink }[]
  related: Partial<Record<PublicCollection, PublicLink[]>>
  highlights: { caption?: string; target: PublicLink }[]
}
export type PublicContentV1 = { [K in PublicCollection]: Common & { collection: K; details: PublicDetails[K] } }[PublicCollection]

type Shape = Record<string, unknown>
const object = (value: unknown): value is Shape => value !== null && typeof value === 'object' && !Array.isArray(value)
export const exact = (value: unknown, required: readonly string[], optional: readonly string[] = []): value is Shape =>
  object(value) && required.every(key => key in value) && Object.keys(value).every(key => required.includes(key) || optional.includes(key))
const string = (value: unknown): value is string => typeof value === 'string'
const isPath = (value: unknown): value is string => string(value) && value.length <= 240 &&
  /^\/(?:[a-z0-9][a-z0-9_.-]*\/)*$/.test(value)
/** Absolute HTTP(S) URL with a host and without credentials or whitespace. The
 * OpenAPI schema publishes this same expression.
 */
export const sourceURLPattern = String.raw`^[Hh][Tt][Tt][Pp][Ss]?://(?:\[[0-9A-Fa-f:.]+\]|[^\\/?#@\s:\[\]]+)(?::[0-9]{0,5})?(?:[/?#]\S*)?$`
const sourceURL = new RegExp(sourceURLPattern, 'u')
export const isPublicSourceURL = (value: unknown): value is string => {
  if (!string(value) || !sourceURL.test(value)) return false
  try { return !!new URL(value).host } catch { return false }
}
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(string)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const oneOf = (value: unknown, options: readonly string[]): boolean => string(value) && options.includes(value)
const arrayOf = (value: unknown, check: (item: unknown) => boolean): boolean => Array.isArray(value) && value.every(check)
const link = (value: unknown): boolean => exact(value, ['collection', 'pathname', 'title']) &&
  oneOf(value.collection, publicCollections) && isPath(value.pathname) && string(value.title)
const crumb = (value: unknown): boolean => exact(value, ['pathname', 'title']) && isPath(value.pathname) && string(value.title)

function rich(value: unknown, depth = 0, budget = { nodes: 0 }): boolean {
  if (depth > 30 || ++budget.nodes > 5000 || !exact(value, ['type'], ['children', 'text', 'format', 'tag', 'pathname', 'listType', 'start', 'value', 'checked']) || !string(value.type)) return false
  if (value.children !== undefined && !arrayOf(value.children, child => rich(child, depth + 1, budget)) ||
    value.text !== undefined && !string(value.text) || value.format !== undefined && !finite(value.format) ||
    value.tag !== undefined && !string(value.tag) || value.pathname !== undefined && !isPath(value.pathname) ||
    value.listType !== undefined && !string(value.listType) || value.start !== undefined && !finite(value.start) ||
    value.value !== undefined && !finite(value.value) || value.checked !== undefined && typeof value.checked !== 'boolean') return false
  if (value.type === 'text') return string(value.text) && value.children === undefined
  if (value.type === 'link') return isPath(value.pathname) && Array.isArray(value.children)
  return ['root', 'paragraph', 'heading', 'quote', 'list', 'listitem', 'linebreak', 'span'].includes(value.type)
}

export const isPublicImage = (value: unknown): value is PublicImage => {
  if (!exact(value, ['title', 'alt', 'urls']) || !string(value.title) || !string(value.alt)) return false
  const urls = value.urls
  return exact(urls, imageVariants) && imageVariants.every(variant => {
    const url = urls[variant]
    return string(url) && url.startsWith('/public/v1/image?')
  })
}
const optionalText = (value: unknown) => value === undefined || string(value)

export type PageBlockType = PublicSection['type']
const blockSchemas: Record<PageBlockType, (value: unknown) => boolean> = {
  prose: value => exact(value, ['type', 'heading', 'body']) && string(value.heading) && rich(value.body),
  selection: value => exact(value, ['type', 'heading', 'items']) && string(value.heading) && arrayOf(value.items, link),
  'governed-image': value => exact(value, ['type', 'heading', 'image']) && string(value.heading) && isPublicImage(value.image),
  hero: value => exact(value, ['type', 'heading', 'image'], ['text']) && string(value.heading) && optionalText(value.text) && isPublicImage(value.image),
  cta: value => exact(value, ['type', 'heading', 'label', 'target'], ['text']) && string(value.heading) && optionalText(value.text) &&
    string(value.label) && link(value.target),
  gallery: value => exact(value, ['type', 'heading', 'items']) && string(value.heading) && Array.isArray(value.items) &&
    value.items.length <= galleryItems && value.items.every(item => exact(item, ['image'], ['caption']) &&
      isPublicImage(item.image) && optionalText(item.caption)),
}

export function isPublicSection(value: unknown, types: readonly PageBlockType[]): boolean {
  return object(value) && string(value.type) && types.includes(value.type as PageBlockType) &&
    blockSchemas[value.type as PageBlockType](value)
}

const detailsSchemas: Record<PublicCollection, (value: unknown) => boolean> = {
  tours: value => exact(value, ['durationDays', 'itinerary', 'inclusions', 'exclusions', 'faq'], ['difficulty', 'cta']) &&
    (value.cta === undefined || exact(value.cta, ['label']) && string(value.cta.label)) &&
    finite(value.durationDays) && (value.difficulty === undefined || oneOf(value.difficulty, ['easy', 'moderate', 'challenging', 'expert'])) &&
    arrayOf(value.itinerary, row => exact(row, ['stage', 'title', 'description']) && finite(row.stage) && string(row.title) && rich(row.description)) &&
    strings(value.inclusions) && strings(value.exclusions) && arrayOf(value.faq, row => exact(row, ['question', 'answer']) && string(row.question) && string(row.answer)),
  destinations: value => exact(value, ['geographicDescription', 'parent', 'children', 'childrenTruncated']) && string(value.geographicDescription) &&
    (value.parent === null || link(value.parent)) && Array.isArray(value.children) && value.children.length <= relatedLinks &&
    value.children.every(link) && typeof value.childrenTruncated === 'boolean',
  experiences: value => exact(value, ['activityIdentity']) && string(value.activityIdentity),
  articles: value => exact(value, ['primaryTopic', 'searchIntent', 'authorName', 'editorialKind', 'sources'], ['reviewedAt', 'contentUpdatedAt']) &&
    string(value.primaryTopic) && string(value.searchIntent) && string(value.authorName) && oneOf(value.editorialKind, ['guide', 'pillar', 'cluster', 'comparison']) &&
    arrayOf(value.sources, row => exact(row, ['label', 'url', 'consultedAt']) && string(row.label) && isPublicSourceURL(row.url) && string(row.consultedAt)) &&
    (value.reviewedAt === undefined || string(value.reviewedAt)) && (value.contentUpdatedAt === undefined || string(value.contentUpdatedAt)),
  pages: value => exact(value, ['pageKind', 'sections']) && oneOf(value.pageKind, ['home', 'institutional', 'commercial-hub', 'library']) &&
    Array.isArray(value.sections) && value.sections.length <= pageSectionsLimit && arrayOf(value.sections, row => object(row) && string(row.type) && Object.hasOwn(blockSchemas, row.type) &&
      blockSchemas[row.type as PageBlockType](row)),
}

/** Closed runtime check for the actual JSON returned to anonymous clients. */
export function isPublicContentV1(value: unknown): value is PublicContentV1 {
  if (!exact(value, ['schemaVersion', 'siteId', 'pathname', 'collection', 'title', 'summary', 'body', 'media', 'seo', 'breadcrumbs', 'contextualLinks', 'related', 'highlights', 'details']) ||
    !exact(value.media, ['hero', 'social', 'gallery']) || value.media.hero !== null && !isPublicImage(value.media.hero) ||
    value.media.social !== null && !isPublicImage(value.media.social) || !Array.isArray(value.media.gallery) ||
    value.media.gallery.length > 100 || !value.media.gallery.every(isPublicImage) ||
    value.schemaVersion !== 1 || !string(value.siteId) || !isPath(value.pathname) || !string(value.title) || !string(value.summary) ||
    !oneOf(value.collection, publicCollections) || !rich(value.body) ||
    !exact(value.seo, ['title', 'description', 'indexIntent'], ['openGraphTitle', 'openGraphDescription']) ||
    !string(value.seo.title) || !string(value.seo.description) || !oneOf(value.seo.indexIntent, ['noindex', 'index']) ||
    value.seo.openGraphTitle !== undefined && !string(value.seo.openGraphTitle) ||
    value.seo.openGraphDescription !== undefined && !string(value.seo.openGraphDescription) ||
    !arrayOf(value.breadcrumbs, crumb) ||
    !arrayOf(value.contextualLinks, row => exact(row, ['label', 'target']) && string(row.label) && link(row.target)) ||
    !object(value.related) || Object.entries(value.related).some(([key, links]) => !publicCollections.includes(key as PublicCollection) || !arrayOf(links, link)) ||
    !arrayOf(value.highlights, row => exact(row, ['target'], ['caption']) && link(row.target) && (row.caption === undefined || string(row.caption)))) return false
  return detailsSchemas[value.collection as PublicCollection](value.details)
}
