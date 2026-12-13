import { getPayload } from 'payload'
import config from '@payload-config'
import { parseSettingsQuery } from '../../../../public/query'
import { readPublicCategoriesV2 } from '../../../../public/categories-v2'
import { publicResponse } from '../../../../public/http'

export const dynamic = 'force-dynamic'

export function GET(request: Request) {
  return publicResponse(async () => {
    const siteId = parseSettingsQuery(request.url, process.env.PUBLIC_READ_SITE_IDS?.trim() ?? '')
    return readPublicCategoriesV2(await getPayload({ config }), siteId)
  })
}
