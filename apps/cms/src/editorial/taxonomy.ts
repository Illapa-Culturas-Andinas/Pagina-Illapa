import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'
import { lockAuthority } from './authority'

export const taxonomyMetadata = ['slug', 'sortOrder', 'indexIntent', 'image']
type DB = Awaited<ReturnType<typeof lockAuthority>>

const normalizedSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function isNormalizedTermSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 80 && normalizedSlug.test(value)
}

export function requireSnapshotSlug(value: unknown): string {
  if (!isNormalizedTermSlug(value)) {
    throw new APIError('Edite el slug y solicite una nueva revisión: se requiere un slug normalizado.', 409)
  }
  return value
}

export function normalizeTermSlug(value: unknown) {
  if (typeof value !== 'string' || value.length > 500 || /[\x00-\x1f\x7f]/.test(value)) {
    throw new APIError('Slug inválido', 400)
  }
  const slug = value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/[ -]+/g, '-')
  if (!isNormalizedTermSlug(slug)) {
    throw new APIError('Use un slug de hasta 80 letras ASCII, números y guiones', 400)
  }
  return slug
}

export async function claimTermSlug(db: DB, collection: string, site: number, id: string, slug: string, publish: boolean) {
  const claimed = await db.execute(sql`INSERT INTO taxonomy_slug_claims (collection, site_id, document_id, slug, published)
    VALUES (${collection}, ${site}, ${id}, ${slug}, ${publish})
    ON CONFLICT (collection, site_id, slug) DO UPDATE SET published = taxonomy_slug_claims.published OR EXCLUDED.published
    WHERE taxonomy_slug_claims.document_id = EXCLUDED.document_id RETURNING slug`)
  if (!claimed.rows.length) throw new APIError('El slug ya existe en esta taxonomía del sitio', 409)
  await db.execute(sql`DELETE FROM taxonomy_slug_claims
    WHERE collection = ${collection} AND site_id = ${site} AND document_id = ${id}
      AND slug <> ${slug} AND (${publish} OR NOT published)`)
}

export async function protectTermParent(db: DB, collection: string, id: string, parent: unknown, slot: 'draft' | 'published') {
  const links = await db.execute<{ target_id: string }>(sql`SELECT target_id FROM content_links
    WHERE collection = ${collection} AND document_id = ${id} AND slot = ${slot} AND field_path = 'parent'`)
  if ((links.rows[0]?.target_id ?? '') === String(parent ?? '')) return
  const used = await db.execute(sql`SELECT 1 FROM content_links WHERE target_collection = ${collection} AND target_id = ${id}
    AND (${slot === 'draft'} OR EXISTS (
      SELECT 1 FROM editorial_events WHERE collection = ${collection} AND document_id = ${id} AND action = 'publish'
    )) LIMIT 1`)
  if (used.rows.length) throw new APIError('No se puede cambiar el padre de un término en uso', 409)
}
