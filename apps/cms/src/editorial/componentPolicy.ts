import { sql } from '@payloadcms/db-postgres'
import { APIError, type PayloadRequest } from 'payload'
import { componentProfile, externalImageHosts } from '../../../../packages/contracts/components-v1.ts'
import { verifiesFingerprint } from './fingerprint.ts'
import { transactionDB } from './authority.ts'
import { validateComponents } from './components.ts'
import { effectiveSections, type DB } from './composition/store.ts'

/** Read the exact published policy in the caller's transaction. A working
 * settings draft never grants a host. Missing policy denies every external host;
 * a broken proof fails closed rather than reusing an older configuration. */
export async function publishedImageHosts(req: PayloadRequest, db: DB, site: number): Promise<string[]> {
  const { rows: [proof] } = await db.execute<{ document: string; version: string; content_hash: string; fingerprint_algorithm: string }>(sql`
    SELECT s.id::text AS document,e.version_id AS version,r.content_hash,r.fingerprint_algorithm FROM site_settings s
    JOIN LATERAL (SELECT version_id FROM editorial_events WHERE collection='site-settings' AND document_id=s.id::text AND action='publish' ORDER BY id DESC LIMIT 1) e ON true
    JOIN editorial_revisions r ON r.collection='site-settings' AND r.document_id=s.id::text AND r.version_id=e.version_id AND r.site_id=s.site_id
    WHERE s.site_id=${site} FOR SHARE OF s`)
  if (!proof) return []
  const fields = req.payload.collections['site-settings'].config.custom?.illapaEditorial?.contentFields
  const versions = await req.payload.findVersions({ collection: 'site-settings', req, overrideAccess: true, depth: 0, limit: 1, where: { id: { equals: proof.version } } })
  const native = versions.docs[0]
  if (!fields || !native || String(native.parent) !== proof.document || !verifiesFingerprint(native.version, fields, site, proof, 'site-settings')) throw new APIError('La política publicada de imágenes externas no supera la verificación de integridad.', 503)
  return externalImageHosts(Reflect.get(native.version, 'externalImageHosts'))
}

export function hasExternalImages(sections: unknown, effective: ReadonlySet<number>): boolean {
  return Array.isArray(sections) && sections.some((row, index) => effective.has(index) && row?.blockType === 'governed-image' && row.source === 'external')
}

export async function assertPageComponents(req: PayloadRequest, site: number, data: Record<string, unknown>, complete: boolean) {
  const db = await transactionDB(req) as unknown as DB
  const effective = await effectiveSections(db, data.id == null ? null : String(data.id), data.template, data.sections)
  const hosts = hasExternalImages(data.sections, effective) ? await publishedImageHosts(req, db, site) : []
  validateComponents(data.sections, complete, { profile: componentProfile(data), effective, allowedImageHosts: hosts })
}
