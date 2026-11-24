import { sql } from '@payloadcms/db-postgres'
import { exact, isPublicSection, type PublicDetails } from '../src/public/contract'
import { PublicReadError } from '../src/public/query'
import { id, pageSections, requiredString, type PublicExtensionProjection } from '../src/public/projections'

type Section = Extract<PublicDetails['pages']['sections'][number], { type: 'prose' | 'governed-image' }>
export type TravelResourceV1 = {
  schemaVersion: 1
  collection: 'travel-resources'
  siteId: string
  pathname: string
  title: string
  indexIntent: 'noindex'
  category: string | null
  tag: string | null
  sections: Section[]
}

const types = ['prose', 'governed-image'] as const
const label = (value: unknown) => value === null || typeof value === 'string'

export function isTravelResourceV1(value: unknown): value is TravelResourceV1 {
  return exact(value, ['schemaVersion', 'collection', 'siteId', 'pathname', 'title', 'indexIntent', 'category', 'tag', 'sections']) &&
    value.schemaVersion === 1 && value.collection === 'travel-resources' && value.indexIntent === 'noindex' &&
    typeof value.siteId === 'string' && typeof value.pathname === 'string' && typeof value.title === 'string' &&
    label(value.category) && label(value.tag) && Array.isArray(value.sections) &&
    value.sections.every(section => isPublicSection(section, types))
}

export const travelResourcesProjection: PublicExtensionProjection = {
  sections(data) {
    const sections = pageSections(data)
    if (sections.some(({ row }) => row.blockType !== 'prose' && row.blockType !== 'governed-image')) throw new PublicReadError(503)
    return sections
  },
  async project(data, context) {
    const { db, site, siteId, pathname, sections } = context
    const categoryId = id(data.category)
    const tagId = id(data.tag)
    const { rows: [taxonomy] } = await db.execute<{ category: string | null; tag: string | null }>(sql`
      SELECT
        (SELECT title FROM categories WHERE id=${categoryId}::integer AND site_id=${site} AND _status='published') AS category,
        (SELECT title FROM tags WHERE id=${tagId}::integer AND site_id=${site} AND _status='published') AS tag
    `)
    if (!taxonomy || data.category != null && taxonomy.category === null || data.tag != null && taxonomy.tag === null) {
      throw new PublicReadError(404)
    }
    return {
      schemaVersion: 1, collection: 'travel-resources', siteId, pathname, title: requiredString(data.title),
      indexIntent: 'noindex', category: taxonomy.category, tag: taxonomy.tag,
      sections: sections.map(({ block, row }, index) => block.project(row, context, index)),
    }
  },
  validate: isTravelResourceV1,
}
