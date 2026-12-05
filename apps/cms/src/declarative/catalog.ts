/** Read-only labels for the panel. It grants nothing: members cannot read the
 * `sites` collection, so this returns only the site identity of their own grants
 * (administrators already read every site and type). Authority is re-read on
 * every request and no entry value is included.
 */
import { APIError, type PayloadRequest } from 'payload'
import { hasGlobalCapability } from '../access/permissions'
import { accessibleSites, activeSiteKey } from '../editorial/activeSite'
import { preauthenticate } from '../editorial/authority'
import { assertSameOrigin } from '../editorial/workspace'
import type { Catalog, CatalogSite, CatalogType } from './form'

const typeLimit = 1000

export async function declarativeCatalog(req: PayloadRequest): Promise<Response> {
  assertSameOrigin(req)
  await preauthenticate(req)
  const manager = await hasGlobalCapability(req, 'declarative.manage')
  const preference = activeSiteKey(req.headers.get('cookie'))
  const scoped = (await accessibleSites(req, true)).filter(site => !preference || preference === site.siteId && site.status !== 'archived')
  const choices = manager ? (await req.payload.db.pool.query<Pick<CatalogSite, 'id' | 'siteId' | 'name' | 'status'>>(
    `SELECT id, site_id AS "siteId", name, status::text FROM sites
      WHERE status <> 'archived' AND ($1::text IS NULL OR site_id = $1) ORDER BY site_id`, [preference])).rows : []
  const sites = [...new Map([...choices.map(site => ({ ...site, roles: [], capabilities: [] })), ...scoped].map(site =>
    [site.id, { ...site, status: site.status as CatalogSite['status'] }])).values()]
  if (!manager && !sites.length) throw new APIError('Editorial resource unavailable', 403)
  const types = await req.payload.db.pool.query<CatalogType>(`SELECT DISTINCT ON (site_id, key)
      id, site_id AS site, key, version::integer AS version, label
    FROM declarative_definitions WHERE site_id = ANY($1::integer[])
    ORDER BY site_id, key, version DESC LIMIT $2`, [sites.map(site => site.id), typeLimit + 1])
  const body: Catalog = { sites, types: types.rows.slice(0, typeLimit), truncated: types.rows.length > typeLimit }
  return Response.json(body, { headers: { 'Cache-Control': 'private, no-store' } })
}
