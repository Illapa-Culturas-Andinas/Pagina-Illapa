import { APIError, type PayloadRequest } from 'payload'
import { preauthenticate, requireEditorialIdentity } from './authority.ts'

/** ADR-007 §2.2: administrative site context. The cookie is a preference that
 * can only narrow what memberships already allow; it never grants access.
 * Server-side callers without a request cookie keep membership-only scope.
 */

export const activeSiteCookie = 'illapa-active-site'
const siteKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

export function isSiteKey(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64 && siteKeyPattern.test(value)
}

/** Reads the active site key from a Cookie header; malformed values are ignored. */
export function activeSiteKey(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader || cookieHeader.length > 8192) return null
  let found: string | null = null
  for (const part of cookieHeader.split(';')) {
    const at = part.indexOf('=')
    if (at < 0 || part.slice(0, at).trim() !== activeSiteCookie) continue
    // Duplicate cookies are ambiguous (e.g. path shadowing): fail closed to no preference.
    if (found !== null) return null
    found = part.slice(at + 1).trim()
  }
  return isSiteKey(found) ? found : null
}

export type AccessibleSite = { id: number; siteId: string; name: string; status: string; market: string; primaryLocale: string; roles: string[] }

/** Sites the current identity holds a live membership on; archived sites are not selectable. */
export async function accessibleSites(req: PayloadRequest): Promise<AccessibleSite[]> {
  const user = requireEditorialIdentity(req)
  const result = await req.payload.db.pool.query<{ id: number; site_id: string; name: string; status: string; market: string; primary_locale: string; roles: string[] }>(
    `SELECT s.id, s.site_id, s.name, s.status::text, s.market, s.primary_locale::text, array_agg(DISTINCT m.role::text ORDER BY m.role::text) AS roles
    FROM site_memberships m JOIN sites s ON s.id = m.site_id JOIN users u ON u.id = m.user_id
    WHERE m.user_id = $1 AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP) AND s.status <> 'archived'
    GROUP BY s.id ORDER BY s.site_id`, [user])
  return result.rows.map(row => ({ id: row.id, siteId: row.site_id, name: row.name, status: row.status, market: row.market,
    primaryLocale: row.primary_locale, roles: row.roles }))
}

/** Membership scope narrowed by the request's active site. A preference naming a
 * site outside the memberships, or one no longer selectable (archived), yields an
 * empty scope, never a wider one. */
export function narrowToActiveSite(memberSiteIds: readonly number[], active: { id: number; status?: string } | null | undefined, preferenceSet: boolean): number[] {
  if (!preferenceSet) return [...memberSiteIds]
  if (!active || active.status === 'archived') return []
  return memberSiteIds.filter(id => id === active.id)
}

export function activeSiteCookieHeader(siteKey: string, secure: boolean) {
  if (!isSiteKey(siteKey)) throw new APIError('Sitio no válido', 400)
  return `${activeSiteCookie}=${siteKey}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${60 * 60 * 24 * 30}${secure ? '; Secure' : ''}`
}

const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Browser-only state change: Origin is mandatory and must name this host. Plain
 * http is accepted only on loopback development hosts. Returns whether the
 * browser origin is https, which decides the Secure attribute (the browser's own
 * Origin cannot be forged by page script, unlike forwarded headers). */
export function requireBrowserOrigin(origin: string | null, host: string | null): { secure: boolean } {
  let parsed: URL
  try { parsed = new URL(origin ?? '') } catch { throw new APIError('Origen no permitido', 403) }
  if (!host || parsed.host !== host || parsed.origin !== origin) throw new APIError('Origen no permitido', 403)
  if (parsed.protocol === 'https:') return { secure: true }
  if (parsed.protocol === 'http:' && loopback.has(parsed.hostname)) return { secure: false }
  throw new APIError('Origen no permitido', 403)
}

/** GET: selectable sites and the effective active site. */
export async function getActiveSite(req: PayloadRequest) {
  await preauthenticate(req)
  const sites = await accessibleSites(req)
  const key = activeSiteKey(req.headers.get('cookie'))
  const active = sites.find(site => site.siteId === key) ?? null
  return Response.json({ active: active?.siteId ?? null, sites }, { headers: { 'Cache-Control': 'no-store' } })
}

/** POST { siteId }: select a site the identity can access. */
export async function setActiveSite(req: PayloadRequest) {
  await preauthenticate(req)
  const { secure } = requireBrowserOrigin(req.headers.get('origin'), req.headers.get('host'))
  const body: unknown = await req.json?.().catch(() => null)
  const siteId = body && typeof body === 'object' ? Reflect.get(body, 'siteId') : undefined
  if (!body || typeof body !== 'object' || Object.keys(body).some(key => key !== 'siteId') || !isSiteKey(siteId)) {
    throw new APIError('Indique un sitio válido.', 400)
  }
  const site = (await accessibleSites(req)).find(candidate => candidate.siteId === siteId)
  if (!site) throw new APIError('No tiene acceso a ese sitio.', 403)
  return Response.json({ active: site.siteId, site }, { headers: { 'Cache-Control': 'no-store', 'Set-Cookie': activeSiteCookieHeader(site.siteId, secure) } })
}
