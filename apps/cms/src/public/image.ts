import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { loadVariant, type Manifest } from '../media/storage'
import { PublicReadError, publicImageURL, type ImageQuery } from './query'
import { projectSettings, projectSettingsV2 } from './settings'
import { projectTerm } from './term'
import { projectRoute } from './v1'
import { pageV2Variant } from './v2'
import { publicSnapshot, type PublicContext } from './snapshot'

/** Whether the projected response really offers this URL, wherever it sits. */
function offers(value: unknown, url: string): boolean {
  if (typeof value === 'string') return value === url
  return !!value && typeof value === 'object' && Object.values(value).some(item => offers(item, url))
}

function project(ctx: PublicContext, query: ImageQuery) {
  if ('brand' in query) return query.brand === 'favicon'
    ? projectSettingsV2(ctx, query.siteId, { navigation: false })
    : projectSettings(ctx, query.siteId, { navigation: false })
  if ('term' in query) return projectTerm(ctx, query.siteId, query.model, query.term, { hierarchy: false })
  return routeImages(ctx, query.siteId, query.pathname)
}

/** Images of unified pages that v1 cannot represent are offered by the v2
 * projection of the same attested snapshot (same section indices). */
async function routeImages(ctx: PublicContext, siteId: string, pathname: string) {
  try { return await projectRoute(ctx, siteId, pathname, true) } catch (error) {
    if (!(error instanceof PublicReadError) || error.status !== 404) throw error
    return projectRoute(ctx, siteId, pathname, false, pageV2Variant)
  }
}

/** The URL identifies a use in a published snapshot, never a media row or storage key. */
export function readPublicImage(payload: Payload, query: ImageQuery) {
  return publicSnapshot(payload, async base => {
    // Replaying the projection verifies the active site, exact approved version
    // and hash, public opt-in and every governed media requirement first.
    const images = new Map<string, string>()
    const ctx = { ...base, images }
    const content = await project(ctx, query)
    const url = publicImageURL(query)
    const mediaId = images.get(url)
    if (!mediaId || !offers(content, url)) throw new PublicReadError(404)
    await ctx.checkBudget()
    const { rows: [media] } = await ctx.db.execute<{ manifest: Manifest }>(sql`
      SELECT m.manifest FROM media m JOIN sites s ON s.id=m.site_id
      WHERE m.id=${mediaId}::integer AND s.site_id=${query.siteId} AND s.status='active'
        AND m.kind='image' AND m.state='published' AND m.revision IS NOT NULL
        AND length(trim(m.license))>0 AND length(trim(m.rights_evidence))>0
        AND NOT EXISTS (SELECT 1 FROM media_withdrawals w WHERE w.media_id=m.id)
      FOR SHARE OF m,s`)
    if (!media) throw new PublicReadError(404)
    const hash = media.manifest?.[query.variant]
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw new PublicReadError(503)
    try { return await ctx.bounded(loadVariant(hash)) } catch { throw new PublicReadError(503) }
  })
}
