
import { isListingCursorV2, listingDefaultLimit, listingMaxLimit } from '../../../../packages/contracts/public-navigation-v2.ts'
import { authorizedSite, closedParams, pathnameValue, PublicReadError } from './query.ts'

export function parseRouteV2Query(url: string, allowed: string) {
  const params = closedParams(url, ['siteId', 'path'])
  const siteId = authorizedSite(params, allowed)
  return { siteId, pathname: pathnameValue(params.get('path') ?? '') }
}

export function parseListingV2Query(url: string, allowed: string) {
  const params = closedParams(url, ['siteId', 'category', 'limit', 'cursor'])
  const siteId = authorizedSite(params, allowed)
  const category = pathnameValue(params.get('category') ?? '')
  const cursor = params.get('cursor')
  const rawLimit = params.get('limit')
  const limit = rawLimit === null ? listingDefaultLimit : Number(rawLimit)
  if (category === '/' || (rawLimit !== null && !/^[1-9]\d*$/.test(rawLimit)) || limit > listingMaxLimit ||
    (cursor !== null && !isListingCursorV2(cursor))) throw new PublicReadError(400)
  return { siteId, category, cursor, limit }
}

export function parseComponentsV2Query(url: string) {
  closedParams(url, [])
}
