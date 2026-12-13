/** HU-04 (RF-12) · Proyección de la vista previa de un borrador.
 *
 * Reutiliza la proyección pública v2 (`projectRoute` + `pageV2Variant`) sobre la
 * última versión guardada de una página, en el mismo tipo de instantánea MVCC
 * que una lectura pública: misma verificación de huella, misma composición con
 * la última publicación de la plantilla y mismos enlaces (solo a lo publicado).
 * Cambian tres cosas, todas acotadas a la página previsualizada:
 * - su dueño es la versión guardada, publicada o no, de un sitio no archivado;
 * - puede usar medios de su sitio que aún no están publicados (nunca retirados);
 * - sus imágenes salen con URLs firmadas por la vista previa.
 *
 * Quien llama ya comprobó el token y la capacidad del actor.
 */
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import type { PublicPageV2 } from '../../../../packages/contracts/public-page-v2.ts'
import { loadVariant, type Manifest } from '../media/storage'
import { PublicReadError } from './query'
import { publicSnapshot } from './snapshot'
import { projectRoute } from './v1'
import { pageV2Variant } from './v2'

export type DraftPreview = { page: PublicPageV2; versionId: string; state: string; unpublishedMedia: number }

export function readDraftPreview(payload: Payload, siteId: string, documentId: string, sign: (mediaId: string, variant: string) => string): Promise<DraftPreview> {
  return publicSnapshot(payload, async base => {
    const preview = { sign, unpublishedMedia: 0 }
    const ctx = { ...base, preview }
    const page = await projectRoute(ctx, siteId, '', false, pageV2Variant, { documentId }) as PublicPageV2
    await ctx.checkBudget()
    // Same snapshot as the projection: the state belongs to the version it rendered.
    const { rows: [resource] } = await ctx.db.execute<{ version_id: string; state: string }>(sql`
      SELECT e.version_id, e.state FROM editorial_resources e JOIN sites s ON s.id=e.site_id
      WHERE s.site_id=${siteId} AND e.collection='pages' AND e.document_id=${documentId}`)
    if (!resource || page.composition?.page.version !== resource.version_id) throw new PublicReadError(503)
    return { page, versionId: resource.version_id, state: resource.state, unpublishedMedia: preview.unpublishedMedia }
  })
}

/** Bytes de una variante de imagen de un medio del sitio: no retirado, con
 * revisión y de un sitio no archivado; publicado o no. */
export function readPreviewImage(payload: Payload, siteId: string, mediaId: string, variant: string): Promise<Buffer> {
  return publicSnapshot(payload, async ctx => {
    await ctx.checkBudget()
    const { rows: [media] } = await ctx.db.execute<{ manifest: Manifest }>(sql`
      SELECT m.manifest FROM available_media m JOIN sites s ON s.id=m.site_id
      WHERE m.id=${mediaId}::integer AND s.site_id=${siteId} AND s.status<>'archived' AND m.kind='image'`)
    if (!media) throw new PublicReadError(404)
    const hash = (media.manifest as Record<string, unknown> | null)?.[variant]
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw new PublicReadError(404)
    try { return await ctx.bounded(loadVariant(hash)) } catch { throw new PublicReadError(503) }
  })
}
