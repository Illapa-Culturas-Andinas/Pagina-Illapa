import { getPayload } from 'payload'
import config from '@payload-config'
import { parsePublicQuery } from '../../../../public/query'
import { readConfiguredPublicContent } from '../../../../public/v1'
import { publicResponse } from '../../../../public/http'

export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  return publicResponse(async () => {
    const { siteId, pathname } = parsePublicQuery(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    return readConfiguredPublicContent(await getPayload({ config }), siteId, pathname)
  })
}
