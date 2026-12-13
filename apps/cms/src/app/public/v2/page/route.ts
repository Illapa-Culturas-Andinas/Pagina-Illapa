import { getPayload } from 'payload'
import config from '@payload-config'
import { parsePublicQuery } from '../../../../public/query'
import { readPublicPageV2 } from '../../../../public/v2'
import { publicResponse } from '../../../../public/http'

export const dynamic = 'force-dynamic'
/** ADR-007 §2.8: GET /public/v2/page?siteId&pathname, same allowlist and query rules as v1. */
export async function GET(request: Request) {
  return publicResponse(async () => {
    const { siteId, pathname } = parsePublicQuery(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    return readPublicPageV2(await getPayload({ config }), siteId, pathname)
  })
}
