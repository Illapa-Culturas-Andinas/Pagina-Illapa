import { getPayload } from 'payload'
import config from '@payload-config'
import { parseListingQuery } from '../../../../public/query'
import { readListing } from '../../../../public/catalog'
import { publicResponse } from '../../../../public/http'

export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  return publicResponse(async () => {
    const query = parseListingQuery(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    return readListing(await getPayload({ config }), query)
  })
}
