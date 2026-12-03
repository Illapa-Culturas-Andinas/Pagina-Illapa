import { getPayload } from 'payload'
import config from '@payload-config'
import { readPublicImage } from '../../../../public/image'
import { parseImageQuery, PublicReadError } from '../../../../public/query'

export const dynamic = 'force-dynamic'
export const revalidate = 0
const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
  'Content-Type': 'image/webp' }

async function serve(request: Request) {
  try {
    const query = parseImageQuery(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    const bytes = await readPublicImage(await getPayload({ config }), query)
    return new Response(request.method === 'HEAD' ? null : new Uint8Array(bytes), {
      headers: { ...headers, 'Content-Length': String(bytes.length) },
    })
  } catch (error) {
    const status = error instanceof PublicReadError ? error.status : 503
    return new Response(null, { status, headers })
  }
}

export { serve as GET, serve as HEAD }
