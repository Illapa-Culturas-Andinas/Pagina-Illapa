import { getPayload } from 'payload'
import config from '@payload-config'
import { parseSettingsQuery } from '../../../../public/query'
import { readSettings } from '../../../../public/settings'
import { publicResponse } from '../../../../public/http'

export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  return publicResponse(async () => {
    const siteId = parseSettingsQuery(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    return readSettings(await getPayload({ config }), siteId)
  })
}
