import { getPayload } from 'payload'
import config from '@payload-config'
import { parseRecordsQuery } from '../../../../public/query'
import { readRecords } from '../../../../public/declarative'
import { publicResponse } from '../../../../public/http'

export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  return publicResponse(async () => {
    const query = parseRecordsQuery(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    return readRecords(await getPayload({ config }), query)
  })
}
