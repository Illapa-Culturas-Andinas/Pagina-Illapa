import { PublicReadError } from './query.ts'
import type { PageBlockType, PublicCollection, PublicLink, RichNode } from './contract'
import type { Payload } from 'payload'

type Row = Record<string, unknown>
type Media = { title: string; alt: string }
type Context = {
  rich: (value: unknown) => RichNode
  resolve: (value: unknown, fallback?: PublicCollection) => PublicLink | null
  media: ReadonlyMap<string, Media>
  parentLink: PublicLink | null
  sections: ReturnType<typeof pageSections>
  imageURL: (section: number, variant: 'original' | 'card' | 'hero') => string
}
type BlockProjection = {
  project: (row: Row, context: Context, section?: number) => Row
  imageId?: (row: Row) => string | null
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
    imageId: row => id(row.image),
    project: (row, { media, imageURL }, section) => {
      const image = media.get(id(row.image) ?? '')
      if (!image) throw new PublicReadError(404)
      if (section === undefined) throw new PublicReadError(503)
      return { type: 'governed-image', heading: row.heading, image: { title: image.title, alt: image.alt,
        urls: { original: imageURL(section, 'original'), card: imageURL(section, 'card'), hero: imageURL(section, 'hero') } } }
    },
  },
}

export function pageSections(data: Row): { block: BlockProjection; row: Row }[] {
  const sections = data.sections ?? []
  if (!Array.isArray(sections) || sections.length > 100) throw new PublicReadError(503)
  return sections.map(row => {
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
    project: (data, { parentLink }) => ({ geographicDescription: data.geographicDescription, parent: parentLink }),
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
    project: (data, context) => ({
      pageKind: data.pageKind,
      sections: context.sections.map(({ block, row }, index) => block.project(row, context, index)),
    }),
  },
}

export function getPublicProjection(collection: unknown): ModelProjection<PublicCollection> | undefined {
  if (typeof collection === 'string' && Object.hasOwn(models, collection)) return models[collection as PublicCollection]
}
