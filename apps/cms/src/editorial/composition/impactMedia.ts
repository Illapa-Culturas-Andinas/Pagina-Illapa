import { sql } from '@payloadcms/db-postgres'
import { APIError, type PayloadRequest } from 'payload'
import { availableMedia } from '../../public/media.ts'
import { componentHasImages, componentImageIds } from '../../public/v2.ts'
import type { DB, ImpactMedia } from './store.ts'
import { componentProfile } from '../../../../../packages/contracts/components-v1.ts'
import { validateComponents } from '../components.ts'
import { hasExternalImages, publishedImageHosts } from '../componentPolicy.ts'
import { verifiesFingerprint } from '../fingerprint.ts'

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
    validate: async (snapshot, site, effective) => {
      try {
        const hosts = hasExternalImages(snapshot.sections, effective) ? await publishedImageHosts(req, db, site) : []
        validateComponents(snapshot.sections, true, { profile: componentProfile(snapshot), effective, allowedImageHosts: hosts })
        return null
      } catch (error) { return error instanceof Error ? error.message : 'Política de componentes incompatible' }
    },
    hasImages: componentHasImages,
    imageIds: componentImageIds,
    versions: async ids => {
      const found = new Map<string, Record<string, unknown>>()
      for (let at = 0; at < ids.length; at += 100) {
        const chunk = ids.slice(at, at + 100)
        const result = await req.payload.findVersions({ collection: 'pages', req, overrideAccess: true, depth: 0, pagination: false, limit: chunk.length,
          where: { id: { in: chunk } } })
        const { rows: proofs } = await db.execute<{ version_id: string; document_id: string; site_id: number; content_hash: string; fingerprint_algorithm: string }>(sql`
          SELECT version_id,document_id,site_id,content_hash,fingerprint_algorithm FROM editorial_revisions WHERE collection='pages'
          AND version_id IN (${sql.join(chunk.map(id => sql`${id}`), sql`,`)})`)
        const fields = req.payload.collections.pages.config.custom?.illapaEditorial?.contentFields
        for (const doc of result.docs) {
          const proof = proofs.find(item => item.version_id === String(doc.id))
          if (!fields || !proof || String(doc.parent) !== proof.document_id || !verifiesFingerprint(doc.version, fields, Number(proof.site_id), proof)) {
            throw new APIError('Una página vinculada no supera la verificación de integridad.', 503)
          }
          found.set(String(doc.id), doc.version as unknown as Record<string, unknown>)
        }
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
