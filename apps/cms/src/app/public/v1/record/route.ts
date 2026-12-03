import { getPayload } from 'payload'
import config from '@payload-config'
import { parseRecordQuery } from '../../../../public/query'
import { readRecord } from '../../../../public/declarative'
import { publicResponse } from '../../../../public/http'

export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  return publicResponse(async () => {
    const query = parseRecordQuery(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    return readRecord(await getPayload({ config }), query)
  })
}
