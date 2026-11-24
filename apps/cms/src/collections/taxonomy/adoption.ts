import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

type DB = Pick<Payload['db']['drizzle'], 'execute'>
type SiteStatus = 'active' | 'draft' | 'archived'
type Collection = 'categories' | 'tags'

/** Read-only adoption gate. A document can have a newer draft while its published slug remains reserved. */
export async function legacyTermSlugCounts(db: DB) {
  const result = await db.execute<{
    site_id: string | null; status: SiteStatus | null; collection: Collection
    missing_slug_count: number; integrity_error_count: number
  }>(sql`
    WITH published AS (
      SELECT 'categories'::text AS collection, id::text AS document_id, site_id, slug FROM categories WHERE _status = 'published'
      UNION ALL
      SELECT 'tags', id::text, site_id, slug FROM tags WHERE _status = 'published'
    ), issues AS (
      SELECT p.site_id, p.collection, p.slug IS NULL AS missing_slug,
        (p.site_id IS NULL OR r.site_id IS DISTINCT FROM p.site_id OR r.document_id IS NULL
          OR (p.slug IS NOT NULL AND c.slug IS NULL)) AS integrity_error
      FROM published p
      LEFT JOIN editorial_resources r USING (collection, document_id)
      LEFT JOIN taxonomy_slug_claims c ON c.collection = p.collection AND c.document_id = p.document_id
        AND c.site_id = p.site_id AND c.slug = p.slug AND c.published
      UNION ALL
      SELECT c.site_id, c.collection, false, true FROM taxonomy_slug_claims c
      WHERE c.published AND NOT EXISTS (SELECT 1 FROM published p WHERE p.collection = c.collection
        AND p.document_id = c.document_id AND p.site_id = c.site_id AND p.slug = c.slug)
    ), slots AS (
      SELECT s.id, s.site_id, s.status::text, t.collection FROM sites s
      CROSS JOIN (VALUES ('categories'), ('tags')) t(collection)
      UNION ALL
      SELECT DISTINCT NULL::integer, NULL::text, NULL::text, collection FROM issues WHERE site_id IS NULL
    )
    SELECT s.site_id, s.status, s.collection,
      count(*) FILTER (WHERE i.missing_slug)::integer AS missing_slug_count,
      count(*) FILTER (WHERE i.integrity_error)::integer AS integrity_error_count
    FROM slots s LEFT JOIN issues i ON i.site_id IS NOT DISTINCT FROM s.id AND i.collection = s.collection
    GROUP BY s.site_id, s.status, s.collection ORDER BY s.site_id, s.collection
  `)
  return result.rows.map(row => {
    let disposition: 'ready' | 'adopt' | 'defer-publication' | 'retain-archived' | 'investigate-integrity' = 'ready'
    if (row.integrity_error_count) disposition = 'investigate-integrity'
    else if (row.missing_slug_count && row.status) {
      disposition = ({ active: 'adopt', draft: 'defer-publication', archived: 'retain-archived' } as const)[row.status]
    }
    return {
      siteId: row.site_id, siteStatus: row.status, collection: row.collection,
      missingSlugCount: row.missing_slug_count, integrityErrorCount: row.integrity_error_count, disposition,
    }
  })
}
