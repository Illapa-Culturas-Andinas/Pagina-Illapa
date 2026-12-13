import { PublicReadError } from './query.ts'
import { galleryItems, type PageBlockType, type PublicCollection, type PublicImage, type PublicLink, type RichNode } from './contract.ts'
import type { Payload } from 'payload'
import { v2OnlyBlocks } from '../collections/content/blocks.ts'
import { v1PageKinds } from '../profiles/model.ts'

type Row = Record<string, unknown>
type Media = { kind: string; title: string; alt: string }
/** A use inside the projected route; the core binds it to the approved snapshot. */
export type RouteImageUse = { section: number; item?: number } | { slot: 'hero' | 'social' } | { slot: 'gallery'; item: number }
type Context = {
  rich: (value: unknown) => RichNode
  resolve: (value: unknown, fallback?: PublicCollection) => PublicLink | null
  media: ReadonlyMap<string, Media>
  parentLink: PublicLink | null
  /** Direct published, available descendants of a hierarchical document. */
  children: { links: PublicLink[]; truncated: boolean }
  sections: ReturnType<typeof pageSections>
  image: (use: RouteImageUse, mediaId: string | null, alt?: unknown) => PublicImage
}
type BlockProjection = {
  /** Null omits a block whose required destination is not publicly available. */
  project: (row: Row, context: Context, section?: number) => Row | null
  imageIds?: (row: Row) => (string | null)[]
}
type ModelProjection<K extends PublicCollection> = {
  collection: K
  project: (data: Row, context: Context) => Row
  parentBreadcrumbs?: true
  sections?: typeof pageSections
}

export type PublicExtensionContext = Context & {
  db: Payload['db']['drizzle']
  site: number
  siteId: string
  pathname: string
}

export type PublicExtensionProjection = {
  sections: typeof pageSections
  project: (data: Row, context: PublicExtensionContext) => Promise<Row>
  validate: (value: unknown) => boolean
}

export const record = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value)
export const id = (value: unknown): string | null => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : typeof value === 'string' && /^[1-9]\d*$/.test(value) ? value : null
export const requiredString = (value: unknown): string => {
  if (typeof value !== 'string') throw new PublicReadError(503)
  return value
}
export const optionalString = (value: unknown): string | undefined => value == null ? undefined : requiredString(value)
export const array = (value: unknown): Row[] => Array.isArray(value) ? value.filter(record) : []

const nonEmpty = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined
const supporting = (row: Row) => nonEmpty(row.text) === undefined ? {} : { text: row.text }
const position = (section: number | undefined) => {
  if (section === undefined) throw new PublicReadError(503)
  return section
}
function galleryRows(row: Row): Row[] {
  if (!Array.isArray(row.items) || row.items.length > galleryItems || !row.items.every(record)) throw new PublicReadError(503)
  return row.items
}

// Entries explicitly grant anonymous projection of these native Page blocks.
const blocks: Readonly<Record<PageBlockType, BlockProjection>> = {
  prose: {
    project: (row, { rich }) => ({ type: 'prose', heading: row.heading, body: rich(row.body) }),
  },
  selection: {
    project: (row, { resolve }) => ({
      type: 'selection', heading: row.heading,
      items: (Array.isArray(row.items) ? row.items : []).flatMap(item => {
        const link = resolve(item)
        return link ? [link] : []
      }),
    }),
  },
  'governed-image': {
    imageIds: row => [id(row.image)],
    project: (row, { image }, section) => ({ type: 'governed-image', heading: row.heading,
      image: image({ section: position(section) }, id(row.image)) }),
  },
  hero: {
    imageIds: row => [id(row.image)],
    project: (row, { image }, section) => ({ type: 'hero', heading: row.heading, ...supporting(row),
      image: image({ section: position(section) }, id(row.image)) }),
  },
  cta: {
    project: (row, { resolve }) => {
      const target = resolve(row.target)
      return target ? { type: 'cta', heading: row.heading, ...supporting(row), label: row.label, target } : null
    },
  },
  gallery: {
    imageIds: row => galleryRows(row).map(item => id(item.image)),
    project: (row, { image }, section) => ({ type: 'gallery', heading: row.heading,
      items: galleryRows(row).map((item, at) => ({ image: image({ section: position(section), item: at }, id(item.image)),
        ...(nonEmpty(item.caption) === undefined ? {} : { caption: item.caption }) })) }),
  },
}

/** Block results in native order; a block never changes the index of another. */
export function projectSections(context: Context) {
  return context.sections.flatMap(({ block, row }, index) => block.project(row, context, index) ?? [])
}

const imageUsages = ['hero', 'social', 'gallery']
export const isImageUsage = (usage: unknown) => typeof usage === 'string' && imageUsages.includes(usage)

/** Editorial media uses of a document. Documents (PDF) are never projected. */
export function contentMedia(data: Row, { image }: Pick<Context, 'image'>) {
  const rows = array(data.mediaReferences)
  const single = (slot: 'hero' | 'social') => {
    const row = rows.find(item => item.usage === slot)
    return row ? image({ slot }, id(row.asset), row.alt) : null
  }
  return { hero: single('hero'), social: single('social'),
    gallery: rows.filter(row => row.usage === 'gallery').map((row, item) => image({ slot: 'gallery', item }, id(row.asset), row.alt)) }
}

const compositionValue = (value: unknown) => value === true || typeof value === 'string' && value !== ''

export function pageSections(data: Row): { block: BlockProjection; row: Row }[] {
  const sections = data.sections ?? []
  if (!Array.isArray(sections) || sections.length > 100) throw new PublicReadError(503)
  // TER-46/47: v1 is frozen and has no notion of linked templates, hidden
  // instances or anchored local components. A page using any of them is not
  // representable in v1 (as with v2-only blocks), so v1 never serves hidden data.
  if (data.template != null || sections.some(row => record(row) && ['slot', 'placement', 'anchor', 'hidden'].some(key => compositionValue(row[key])))) {
    throw new PublicReadError(404)
  }
  return sections.map(row => {
    // ADR-007 §2.8: v1 is frozen. Components of the v2 catalog are valid content
    // that v1 cannot represent: the page is unavailable through v1, not corrupt.
    if (record(row) && (row.blockType === 'governed-image' && row.source === 'external' || typeof row.blockType === 'string' && v2OnlyBlocks.includes(row.blockType))) throw new PublicReadError(404)
    if (!record(row) || typeof row.blockType !== 'string' || !Object.hasOwn(blocks, row.blockType)) throw new PublicReadError(503)
    return { block: blocks[row.blockType as PageBlockType], row }
  })
}

// Membership is the explicit public opt-in. Payload collection configuration
// alone grants no permission to read a native snapshot or expose a link.
const models: { readonly [K in PublicCollection]: ModelProjection<K> } = {
  tours: {
    collection: 'tours',
    project: (data, { rich }) => ({
      // Only the visible label, and only with recorded verification. The
      // commercial reference and its evidence stay private.
      ...(record(data.cta) && nonEmpty(data.cta.label) && nonEmpty(data.cta.verificationEvidence) ? { cta: { label: data.cta.label } } : {}),
      durationDays: data.durationDays,
      ...(optionalString(data.difficulty) !== undefined ? { difficulty: optionalString(data.difficulty) } : {}),
      itinerary: array(data.itinerary).map(row => ({ stage: row.stage, title: row.title, description: rich(row.description) })),
      inclusions: array(data.inclusions).map(row => row.item),
      exclusions: array(data.exclusions).map(row => row.item),
      faq: array(data.faq).map(row => ({ question: row.question, answer: row.answer })),
    }),
  },
  destinations: {
    collection: 'destinations',
    parentBreadcrumbs: true,
    project: (data, { parentLink, children }) => ({ geographicDescription: data.geographicDescription, parent: parentLink,
      children: children.links, childrenTruncated: children.truncated }),
  },
  experiences: {
    collection: 'experiences',
    project: data => ({ activityIdentity: data.activityIdentity }),
  },
  articles: {
    collection: 'articles',
    project: data => ({
      primaryTopic: data.primaryTopic, searchIntent: data.searchIntent, authorName: data.authorName,
      editorialKind: data.editorialKind,
      sources: array(data.sources).map(row => ({ label: row.label, url: row.url, consultedAt: row.consultedAt })),
      ...(optionalString(data.reviewedAt) !== undefined ? { reviewedAt: optionalString(data.reviewedAt) } : {}),
      ...(optionalString(data.contentUpdatedAt) !== undefined ? { contentUpdatedAt: optionalString(data.contentUpdatedAt) } : {}),
    }),
  },
  pages: {
    collection: 'pages',
    sections: pageSections,
    project: (data, context) => {
      // Only the v1 page kinds are representable: 'generic' and the ADR-007
      // profiles are served by v2 (ADR-007 §2.8, v1 is frozen).
      if (!isV1Page(data)) throw new PublicReadError(404)
      return { pageKind: data.pageKind, sections: projectSections(context) }
    },
  },
}

/** Whether the frozen v1 contract represents this unified page snapshot. */
export const isV1Page = (data: Row) => typeof data.pageKind === 'string' && v1PageKinds.includes(data.pageKind)

export function getPublicProjection(collection: unknown): ModelProjection<PublicCollection> | undefined {
  if (typeof collection === 'string' && Object.hasOwn(models, collection)) return models[collection as PublicCollection]
}
