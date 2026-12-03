/** Read-only labels for the panel. It grants nothing: members cannot read the
 * `sites` collection, so this returns only the site identity of their own grants
 * (administrators already read every site and type). Authority is re-read on
 * every request and no entry value is included.
 */
import { APIError, type PayloadRequest } from 'payload'
import { isAdministrator } from '../access/administrator'
import { preauthenticate, requireEditorialIdentity } from '../editorial/authority'
import { assertSameOrigin } from '../editorial/workspace'
import type { Catalog, CatalogSite, CatalogType } from './form'

const typeLimit = 1000

export async function declarativeCatalog(req: PayloadRequest): Promise<Response> {
  assertSameOrigin(req)
  await preauthenticate(req)
  const user = requireEditorialIdentity(req)
  const administrator = await isAdministrator({ req })
  const sites = await req.payload.db.pool.query<CatalogSite>(`SELECT s.id, s.site_id AS "siteId", s.name, s.status::text AS status,
      COALESCE(array_agg(m.role::text ORDER BY m.role::text) FILTER (WHERE m.id IS NOT NULL), '{}') AS roles
    FROM sites s LEFT JOIN site_memberships m ON m.site_id = s.id AND m.user_id = $1
    WHERE $2::boolean OR m.id IS NOT NULL GROUP BY s.id ORDER BY s.site_id`, [user, administrator])
  if (!administrator && !sites.rows.length) throw new APIError('Editorial resource unavailable', 403)
  const types = await req.payload.db.pool.query<CatalogType>(`SELECT DISTINCT ON (site_id, key)
      id, site_id AS site, key, version::integer AS version, label
    FROM declarative_definitions WHERE site_id = ANY($1::integer[])
    ORDER BY site_id, key, version DESC LIMIT $2`, [sites.rows.map(site => site.id), typeLimit + 1])
  const body: Catalog = { sites: sites.rows, types: types.rows.slice(0, typeLimit), truncated: types.rows.length > typeLimit }
  return Response.json(body, { headers: { 'Cache-Control': 'private, no-store' } })
}
