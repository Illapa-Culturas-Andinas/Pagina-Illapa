import { getPayload } from 'payload'
import config from '@payload-config'
import { parseListingV2Query } from '../../../../public/navigation-v2-query'
import { readPublicListingV2 } from '../../../../public/listing-v2'
import { publicResponse } from '../../../../public/http'

export const dynamic = 'force-dynamic'

export function GET(request: Request) {
  return publicResponse(async () => {
    const query = parseListingV2Query(request.url, process.env.PUBLIC_READ_SITE_IDS?.trim() ?? '')
    return readPublicListingV2(await getPayload({ config }), query)
  })
}
