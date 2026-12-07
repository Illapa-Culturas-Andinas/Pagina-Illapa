import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'
import type { lockAuthority } from './authority.ts'
import { isLegacyCollection } from '../migration/legacy/map.ts'

type DB = Awaited<ReturnType<typeof lockAuthority>>

/** ADR-007 M4 (TER-37/38): once a site is migrated (or a document has a page
 * that replaces it), the former collections are read-only. The same rule is
 * enforced for the runtime role by the trigger illapa_legacy_read_only. */
export async function assertLegacyWritable(db: DB, site: number, collection: string, id: string | null) {
  if (!isLegacyCollection(collection)) return
  const { rows } = await db.execute(sql`SELECT 1 FROM legacy_site_freeze WHERE site_id = ${site}
    UNION ALL SELECT 1 FROM legacy_content_map WHERE legacy_collection = ${collection} AND legacy_id = ${id ?? ''} AND state <> 'rolled-back' LIMIT 1`)
  if (rows.length) throw new APIError('El contenido heredado es de solo lectura tras su migración a Páginas. Edite la página que lo sustituye.', 409)
}
