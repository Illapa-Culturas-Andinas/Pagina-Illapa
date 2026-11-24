import type { PublishedRoute } from './resolve'

/** Call only with a route returned by resolvePublishedRoute. A reviewed caller
 * must explicitly approve the site and collection before receiving a path. */
export function projectPath(route: PublishedRoute | null, policies: readonly {
  siteId: string
  contentType: PublishedRoute['contentType']
}[] = []): { pathname: string } | null {
  if (!route || !policies.some(policy => policy.siteId === route.siteId && policy.contentType === route.contentType)) return null
  return { pathname: route.pathname }
}
