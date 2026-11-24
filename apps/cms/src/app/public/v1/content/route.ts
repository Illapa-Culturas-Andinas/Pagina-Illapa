import { getPayload } from 'payload'
import config from '@payload-config'
import { parsePublicQuery, PublicReadError, readConfiguredPublicContent } from '../../../../public/v1'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' }
export async function GET(request: Request) {
  try {
    const { siteId, pathname } = parsePublicQuery(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    const payload = await getPayload({ config })
    return Response.json(await readConfiguredPublicContent(payload, siteId, pathname), { headers })
  } catch (error) {
    const status = error instanceof PublicReadError ? error.status : 503
    return Response.json({ error: { code: status === 400 ? 'INVALID_REQUEST' : status === 404 ? 'NOT_FOUND' : 'UNAVAILABLE', message: status === 400 ? 'Invalid request' : status === 404 ? 'Content unavailable' : 'Service unavailable' } }, { status, headers })
  }
}
