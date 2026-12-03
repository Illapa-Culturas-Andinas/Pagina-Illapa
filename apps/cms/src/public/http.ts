import { PublicReadError } from './query'

const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' }
export async function publicResponse(read: () => Promise<unknown>) {
  try {
    return Response.json(await read(), { headers })
  } catch (error) {
    const status = error instanceof PublicReadError ? error.status : 503
    return Response.json({ error: { code: status === 400 ? 'INVALID_REQUEST' : status === 404 ? 'NOT_FOUND' : 'UNAVAILABLE', message: status === 400 ? 'Invalid request' : status === 404 ? 'Content unavailable' : 'Service unavailable' } }, { status, headers })
  }
}
