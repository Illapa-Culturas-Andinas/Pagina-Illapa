import { getPayload } from 'payload'
import config from '@payload-config'
import { parseTermQuery } from '../../../../public/query'
import { readTerm } from '../../../../public/term'
import { publicResponse } from '../../../../public/http'

export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  return publicResponse(async () => {
    const query = parseTermQuery(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    return readTerm(await getPayload({ config }), query)
  })
}
