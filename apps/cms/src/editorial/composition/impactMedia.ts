import { sql } from '@payloadcms/db-postgres'
import type { PayloadRequest } from 'payload'
import { availableMedia } from '../../public/media.ts'
import { componentHasImages, componentImageIds } from '../../public/v2.ts'
import type { DB, ImpactMedia } from './store.ts'

/** R2-1 · Media rules of the template impact, taken from the public read:
 * the v2 image table and the public media view. The exact page versions the
 * ledger names (template_page_links.version_id, bound to the attested revision
 * by a deferred PostgreSQL guard) are read in the caller's transaction.
 *
 * `lock` (publication command): the media rows are locked FOR SHARE before
 * their availability is read, in a separate statement so that a withdrawal
 * committed while waiting is seen. A media withdrawal locks the row FOR UPDATE
 * (media/commands.ts), so it either commits before (and the publication is
 * refused) or waits for the publication (and then behaves like any later
 * withdrawal: the governed retirement takes the page down, fail-closed). */
export function impactMedia(req: PayloadRequest, db: DB, lock = false): ImpactMedia {
  return {
    hasImages: componentHasImages,
    imageIds: componentImageIds,
    versions: async ids => {
      const found = new Map<string, Record<string, unknown>>()
      for (let at = 0; at < ids.length; at += 100) {
        const chunk = ids.slice(at, at + 100)
        const result = await req.payload.findVersions({ collection: 'pages', req, overrideAccess: true, depth: 0, pagination: false, limit: chunk.length,
          where: { id: { in: chunk } } })
        for (const doc of result.docs) found.set(String(doc.id), doc.version as unknown as Record<string, unknown>)
      }
      return found
    },
    available: async (site, ids) => {
      const numeric = ids.filter(value => /^[1-9]\d{0,9}$/.test(value))
      if (!numeric.length) return new Map()
      if (lock) await db.execute(sql`SELECT id FROM media WHERE site_id = ${site} AND id IN (${sql.join(numeric.map(value => sql`${value}::integer`), sql`,`)}) ORDER BY id FOR SHARE`)
      return availableMedia(db as never, site, numeric, false)
    },
  }
}
