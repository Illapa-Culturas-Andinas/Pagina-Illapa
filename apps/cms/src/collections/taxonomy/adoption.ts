import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

type DB = Payload['db']['drizzle']

export type LegacyTermCount = { siteId: string; collection: 'categories' | 'tags'; missingSlugCount: number }

/** Read-only adoption gate. Historical approved versions are never rewritten. */
export async function legacyTermSlugCounts(db: DB): Promise<LegacyTermCount[]> {
  const result = await db.execute<{ site_id: string; collection: 'categories' | 'tags'; missing_slug_count: number }>(sql`
    SELECT s.site_id, 'categories'::text AS collection, count(c.id)::integer AS missing_slug_count
    FROM sites s LEFT JOIN categories c ON c.site_id = s.id AND c._status = 'published' AND c.slug IS NULL
    GROUP BY s.site_id
    UNION ALL
    SELECT s.site_id, 'tags'::text AS collection, count(t.id)::integer AS missing_slug_count
    FROM sites s LEFT JOIN tags t ON t.site_id = s.id AND t._status = 'published' AND t.slug IS NULL
    GROUP BY s.site_id
    ORDER BY site_id, collection
  `)
  return result.rows.map(row => ({ siteId: row.site_id, collection: row.collection, missingSlugCount: row.missing_slug_count }))
}
