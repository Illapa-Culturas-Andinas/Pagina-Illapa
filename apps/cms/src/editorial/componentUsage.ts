import { sql } from '@payloadcms/db-postgres'
import type { PayloadRequest } from 'payload'
import type { TemplateSlotType } from './composition/model.ts'
import { withTemplateReadAuthority } from './templateAuthority.ts'

const pageSize = 50

export function readComponentUsage(req: PayloadRequest, blockType: TemplateSlotType, page: number) {
  return withTemplateReadAuthority(req, async db => {
    // Read the attested working and published revisions, including free pages.
    // Payload stores each catalog block in its own native version table. Only
    // existence is needed, so no content or security-definer projection is read.
    const blockTable = sql.identifier(`_pages_v_blocks_${blockType.replaceAll('-', '_')}`)
    const { rows: sites } = await db.execute<{ site_id: string; name: string; working: number; published: number }>(sql`
      WITH revisions AS (
        SELECT site_id, document_id, version_id, false AS published
        FROM editorial_resources WHERE collection = 'pages'
        UNION ALL
        SELECT c.site_id, c.document_id, e.version_id, true
        FROM route_claims c
        JOIN LATERAL (
          SELECT version_id FROM route_events WHERE site_id = c.site_id AND collection = c.collection
            AND document_id = c.document_id AND pathname = c.pathname ORDER BY id DESC LIMIT 1
        ) e ON true
        WHERE c.collection = 'pages' AND c.state = 'published'
      )
      SELECT s.site_id, s.name, count(*) FILTER (WHERE NOT r.published)::integer AS working,
        count(*) FILTER (WHERE r.published)::integer AS published
      FROM revisions r
      JOIN sites s ON s.id = r.site_id
      JOIN _pages_v v ON v.id::text = r.version_id AND v.parent_id::text = r.document_id AND v.version_site_id = r.site_id
      WHERE EXISTS (SELECT 1 FROM ${blockTable} b WHERE b._parent_id = v.id AND b._path = 'version.sections')
      GROUP BY s.site_id, s.name ORDER BY s.site_id`)

    const { rows } = await db.execute<{ id: number; title: string; working_slots: number; published_slots: number; version: number | null }>(sql`
      SELECT r.template_id AS id, v.title, w.slots AS working_slots, p.slots AS published_slots, latest.version
      FROM template_resources r
      JOIN template_revisions v ON v.template_id = r.template_id AND v.revision = r.revision
      LEFT JOIN LATERAL (
        SELECT version, structure FROM template_publications WHERE template_id = r.template_id ORDER BY version DESC LIMIT 1
      ) latest ON true
      CROSS JOIN LATERAL (SELECT count(*)::integer AS slots FROM jsonb_array_elements(v.structure->'slots') slot WHERE slot->>'type' = ${blockType}) w
      CROSS JOIN LATERAL (SELECT count(*)::integer AS slots FROM jsonb_array_elements(latest.structure->'slots') slot WHERE slot->>'type' = ${blockType}) p
      WHERE w.slots > 0 OR p.slots > 0
      ORDER BY v.title, r.template_id LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}`)

    return { sites, templates: rows.slice(0, pageSize), more: rows.length > pageSize }
  })
}
