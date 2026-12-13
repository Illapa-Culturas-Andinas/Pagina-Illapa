import { APIError, type PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { preauthenticate } from './authority.ts'
import { readAuthority, requestAuthorityRead } from '../access/permissions.ts'
import type { SiteCapability } from '../access/capabilities'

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

export type AccessibleSite = { id: number; siteId: string; name: string; status: string; market: string; primaryLocale: string; roles: string[]; roleNames: string[]; capabilities: SiteCapability[] }

const readSites = requestAuthorityRead((req, user) => readAuthority(req, async db => {
    const { rows } = await db.execute<AccessibleSite>(sql`
      SELECT s.id, s.site_id AS "siteId", s.name, s.status::text, s.market, s.primary_locale AS "primaryLocale",
        memberships.roles, memberships."roleNames",
        permitted.capabilities
      FROM sites s CROSS JOIN LATERAL (
        SELECT COALESCE(array_agg(COALESCE(r.preset, r.name) ORDER BY r.name), '{}') AS roles,
          COALESCE(array_agg(r.name ORDER BY r.name), '{}') AS "roleNames"
        FROM site_memberships m JOIN authorization_roles r ON r.id = m.authorization_role_id
        WHERE m.site_id = s.id AND m.user_id = ${user}
      ) memberships CROSS JOIN LATERAL
        (SELECT ARRAY(SELECT c FROM illapa_site_capabilities(${user}, s.id) c ORDER BY c) AS capabilities) permitted
      WHERE cardinality(permitted.capabilities) > 0
      ORDER BY s.site_id`)
    return rows
}))

export async function accessibleSites(req: PayloadRequest, includeArchived = false): Promise<AccessibleSite[]> {
  if (!req.user || req.user.collection !== 'users') return []
  const sites = await readSites(req)
  return includeArchived ? sites : sites.filter(site => site.status !== 'archived')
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
  return Response.json({ actor: String(req.user!.id), active: active?.siteId ?? null, sites }, { headers: { 'Cache-Control': 'no-store' } })
}

/** POST { siteId }: select a site the identity can access. */
export async function setActiveSite(req: PayloadRequest) {
  await preauthenticate(req)
  const { secure } = requireBrowserOrigin(req.headers.get('origin'), req.headers.get('host'))
  const body: unknown = await req.json?.().catch(() => null)
  const siteId = body && typeof body === 'object' ? Reflect.get(body, 'siteId') : undefined
  if (!body || typeof body !== 'object' || Object.keys(body).some(key => !['siteId', 'onlyIfUnset', 'expectedActor'].includes(key)) || !isSiteKey(siteId) ||
    Reflect.has(body, 'onlyIfUnset') && typeof Reflect.get(body, 'onlyIfUnset') !== 'boolean') {
    throw new APIError('Indique un sitio válido.', 400)
  }
  if (Reflect.has(body, 'expectedActor') && Reflect.get(body, 'expectedActor') !== String(req.user!.id)) {
    throw new APIError('La sesión cambió. Actualice el panel para continuar.', 409)
  }
  const sites = await accessibleSites(req)
  const current = sites.find(candidate => candidate.siteId === activeSiteKey(req.headers.get('cookie')))
  if (Reflect.get(body, 'onlyIfUnset') === true && current) {
    return Response.json({ actor: String(req.user!.id), active: current.siteId, site: current, sites }, { headers: { 'Cache-Control': 'no-store' } })
  }
  const site = sites.find(candidate => candidate.siteId === siteId)
  if (!site) throw new APIError('No tiene acceso a ese sitio.', 403)
  return Response.json({ actor: String(req.user!.id), active: site.siteId, site, sites }, { headers: { 'Cache-Control': 'no-store', 'Set-Cookie': activeSiteCookieHeader(site.siteId, secure) } })
}
