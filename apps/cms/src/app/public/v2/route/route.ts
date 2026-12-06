import { getPayload } from 'payload'
import config from '@payload-config'
import { parseRouteV2Query } from '../../../../public/navigation-v2-query'
import { readPublicRouteV2 } from '../../../../public/route-v2'
import { publicResponse } from '../../../../public/http'

export const dynamic = 'force-dynamic'

export function GET(request: Request) {
  return publicResponse(async () => {
    const { siteId, pathname } = parseRouteV2Query(request.url, process.env.PUBLIC_READ_SITE_IDS?.trim() ?? '')
    return readPublicRouteV2(await getPayload({ config }), siteId, pathname)
  })
}
