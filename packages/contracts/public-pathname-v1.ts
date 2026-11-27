/** Canonical public route for contract consumers. No Payload or server imports.
 *
 * Same rules as the CMS router contract v1
 * (`apps/cms/src/routing/pathname.ts`); a parity test fails if they diverge.
 */
export const publicPathnameLength = 240
/** Inputs the server accepts before normalizing. Published by the OpenAPI schema. */
export const publicPathnameInputPattern = '^/(?!/)[A-Za-z0-9/_.-]*$'
const input = new RegExp(publicPathnameInputPattern)
const reserved = ['admin', 'api', '_next', '_vercel', 'robots.txt', 'sitemap.xml', 'favicon.ico']

/** The route the server will answer with, or null when it would reject it. */
export function normalizePublicPathname(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > publicPathnameLength || !input.test(value)) return null
  const segments = value.toLowerCase().split('/').filter(Boolean)
  if (segments.some(part => !/^[a-z0-9_][a-z0-9_.-]*$/.test(part))) return null
  if (segments.length && (reserved.includes(segments[0]) || segments[0].startsWith('sitemap'))) return null
  const normalized = segments.length ? '/' + segments.map(part => part.replace(/_/g, '-').replace(/-+/g, '-')).join('/') + '/' : '/'
  return normalized.length > publicPathnameLength || normalized.split('/').some(part => part.startsWith('-')) ? null : normalized
}
