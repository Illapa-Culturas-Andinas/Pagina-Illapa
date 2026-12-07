import { sql } from '@payloadcms/db-postgres'
import { PublicReadError, publicImageURL, type ImageTarget } from './query.ts'
import type { PublicContext } from './snapshot'
import { imageVariants, type PublicImage } from './contract.ts'

export type MediaRow = { id: number; kind: string; title: string; alt: string }

/** Effective media only: same active site, published, and not withdrawn.
 * `activeSite: false` (template impact, R2-1) applies every rule except the
 * site lifecycle, so a page of a site that is not active today is judged by
 * what its own media would be once the site is served again. */
export async function availableMedia(db: PublicContext['db'], site: number, ids: string[], activeSite = true) {
  const media = new Map<string, MediaRow>()
  if (!ids.length) return media
  const current = await db.execute<MediaRow>(sql`
    SELECT m.id,m.kind,l.title,l.alt FROM available_media m
    JOIN sites s ON s.id=m.site_id AND (s.status='active' OR ${!activeSite})
    JOIN media_locales l ON l._parent_id=m.id AND l._locale::text=s.primary_locale::text
    WHERE m.site_id=${site} AND m.state='published'
      AND m.id IN (${sql.join(ids.map(value => sql`${value}::integer`), sql`,`)})`)
  for (const row of current.rows) media.set(String(row.id), row)
  return media
}

/** The only way a projection emits an image. The URL names a use inside one
 * approved snapshot; the image route replays that projection to authorize it.
 */
export function publicImage({ images, siteId, target, generation, media, mediaId, alt }: {
  images: PublicContext['images']
  siteId: string
  target: ImageTarget
  generation: string
  media: ReadonlyMap<string, { kind: string; title: string; alt: string }>
  mediaId: string | null
  alt?: unknown
}): PublicImage {
  const row = mediaId ? media.get(mediaId) : undefined
  if (!mediaId || !row || row.kind !== 'image') throw new PublicReadError(404)
  const urls = Object.fromEntries(imageVariants.map(variant => {
    const url = publicImageURL({ ...target, siteId, variant, generation })
    if (images) {
      if ((images.get(url) ?? mediaId) !== mediaId) throw new PublicReadError(503)
      images.set(url, mediaId)
    }
    return [variant, url]
  })) as PublicImage['urls']
  return { title: row.title, alt: typeof alt === 'string' && alt.trim() ? alt : row.alt, urls }
}
