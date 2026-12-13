import { getPayload } from 'payload'
import config from '@payload-config'
import { publicResponse } from '../../../../public/http'
import { parseSettingsQuery } from '../../../../public/query'
import { readSettingsV2 } from '../../../../public/settings'

export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  return publicResponse(async () => {
    const siteId = parseSettingsQuery(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    return readSettingsV2(await getPayload({ config }), siteId)
  })
}
