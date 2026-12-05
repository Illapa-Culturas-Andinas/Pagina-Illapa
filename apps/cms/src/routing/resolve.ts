import { APIError, createLocalReq, type PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { currentActor, lockAuthority, transactionDB, requireEditorialIdentity, preauthenticate } from '../editorial/authority'
import { activeSiteKey } from '../editorial/activeSite'
import { assertHomeRoute, normalizePathname } from './pathname'
import type { ContentType } from '../collections/content/fields'

export type PublishedRoute = {
  siteId: string; pathname: string; contentType: ContentType; contentId: string
  approvedVersion: string; state: 'published'; pageKind?: string
  breadcrumbs: { pathname: string; title: string }[]
}

/** Private preliminary TER-13 handoff. No endpoint, Host inference, cache,
 * absolute canonical or anonymous access. Reads only the published document.
 */
export async function resolvePublishedRoute(req: PayloadRequest, siteId: string, pathname: string): Promise<PublishedRoute | null> {
  await preauthenticate(req)
  const preference = activeSiteKey(req.headers?.get('cookie'))
  if (preference && preference !== siteId) return null
  if (req.transactionID) throw new APIError('Resolver owns its transaction', 400)
  const local = await createLocalReq({ user: req.user ?? undefined }, req.payload)
  const transactionID = await req.payload.db.beginTransaction({ isolationLevel: 'read committed' })
  if (transactionID == null) throw new APIError('Transactions required', 503)
  local.transactionID = transactionID
  try {
    await lockAuthority(local); await currentActor(local)
    const result = await resolveInTransaction(local, siteId, pathname)
    await req.payload.db.commitTransaction(transactionID)
    return result
  } catch (error) { await req.payload.db.rollbackTransaction(transactionID); throw error }
}

async function resolveInTransaction(req: PayloadRequest, siteId: string, pathname: string): Promise<PublishedRoute | null> {
  const actor = requireEditorialIdentity(req), path = normalizePathname(pathname)
  // Use the transaction connection throughout; the publication guard keeps the
  // ownership pointer and Payload's published document in the same generation.
  const db = await transactionDB(req)
  const result = await db.execute<{ site_id: number; collection: ContentType; document_id: string; version_id: string }>(sql`SELECT c.site_id,c.collection,c.document_id,e.version_id
    FROM route_claims c JOIN sites s ON s.id=c.site_id
    JOIN LATERAL (SELECT version_id FROM route_events WHERE site_id=c.site_id AND collection=c.collection AND document_id=c.document_id ORDER BY id DESC LIMIT 1) e ON true
    WHERE s.site_id=${siteId} AND s.status='active' AND c.pathname=${path} AND c.state='published'
    AND illapa_can_editorial(${actor}, s.id, c.collection, 'read') FOR SHARE OF s`)
  const owner = result.rows[0]
  if (!owner) return null
  const doc = await req.payload.findByID({ collection: owner.collection, id: owner.document_id, req, overrideAccess: false, draft: false, depth: 0 })
  try { assertHomeRoute(owner.collection, doc) } catch { throw new APIError('Portada publicada incoherente; requiere una corrección editorial revisada.', 409) }
  const paths = new Set<string>(['/'])
  const segments = path.split('/').filter(Boolean)
  if (owner.collection === 'destinations') {
    const parents: string[] = [], visited = new Set<string>([owner.document_id])
    let parent = Reflect.get(doc, 'parent') as number | null | undefined
    while (parent) {
      if (visited.has(String(parent)) || visited.size >= 50) throw new APIError('Jerarquía publicada no válida', 409)
      visited.add(String(parent))
      const claim = await db.execute<{ pathname: string }>(sql`SELECT pathname FROM route_claims WHERE site_id=${owner.site_id} AND collection='destinations' AND document_id=${String(parent)} AND state='published'`)
      if (!claim.rows[0]) break
      parents.unshift(claim.rows[0].pathname)
      const ancestor = await req.payload.findByID({ collection: 'destinations', id: parent, req, overrideAccess: false, draft: false, depth: 0 })
      parent = ancestor.parent as number | null | undefined
    }
    parents.forEach(parent => paths.add(parent)); paths.add(path)
  } else for (let at = 1; at <= segments.length; at++) paths.add('/' + segments.slice(0, at).join('/') + '/')
  const breadcrumbs: PublishedRoute['breadcrumbs'] = []
  for (const candidate of paths) {
    const ancestor = await db.execute<{ collection: ContentType; document_id: string }>(sql`SELECT collection,document_id FROM route_claims WHERE site_id=${owner.site_id} AND pathname=${candidate} AND state='published'`)
    if (!ancestor.rows[0]) continue
    const page = await req.payload.findByID({ collection: ancestor.rows[0].collection, id: ancestor.rows[0].document_id, req, overrideAccess: false, draft: false, depth: 0 })
    breadcrumbs.push({ pathname: candidate, title: page.title })
  }
  return { siteId, pathname: path, contentType: owner.collection, contentId: owner.document_id, approvedVersion: owner.version_id, state: 'published',
    ...('pageKind' in doc && doc.pageKind ? { pageKind: doc.pageKind } : {}), breadcrumbs }
}
