import { getPayload } from 'payload'
import config from '@payload-config'
import { readPublicImage } from './image'
import { PublicReadError, type ImageQuery } from './query'

const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
  'Content-Type': 'image/webp' }

export async function imageResponse(request: Request, parse: (url: string, allowed: string) => ImageQuery) {
  try {
    const query = parse(request.url, process.env.PUBLIC_READ_SITE_IDS ?? '')
    const bytes = await readPublicImage(await getPayload({ config }), query)
    return new Response(request.method === 'HEAD' ? null : new Uint8Array(bytes), {
      headers: { ...headers, 'Content-Length': String(bytes.length) },
    })
  } catch (error) {
    const status = error instanceof PublicReadError ? error.status : 503
    return new Response(null, { status, headers })
  }
}
