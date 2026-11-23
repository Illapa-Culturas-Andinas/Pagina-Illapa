import type { Payload, TypedUser } from 'payload'

/** Internal TER-13 handoff. The caller passes an immutable relationship ID from
 * an approved content snapshot. Each URL independently enforces authorization. */
export async function publishedMediaURLs(payload: Payload, user: TypedUser, siteId: string, assetId: number) {
  if (user?.collection !== 'users' || !Number.isSafeInteger(assetId)) return null
  const { rows } = await payload.db.pool.query<{ revision: string; kind: string }>(`
    SELECT m.revision,m.kind FROM available_media m JOIN sites s ON s.id=m.site_id
    WHERE s.site_id=$1 AND s.status='active' AND m.id=$2 AND m.state='published'
    AND EXISTS (SELECT 1 FROM site_memberships g JOIN users u ON u.id=g.user_id
      WHERE g.site_id=s.id AND u.id=$3 AND (u.lock_until IS NULL OR u.lock_until<=now()))`, [siteId, assetId, user.id])
  const media = rows[0]
  if (!media) return null
  const root = '/assets/' + media.revision + '/'
  return media.kind === 'document' ? { document: root + 'document' } : { original: root + 'original', card: root + 'card', hero: root + 'hero' }
}
