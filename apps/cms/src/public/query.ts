import { normalizePathname } from '../routing/pathname.ts'

export class PublicReadError extends Error {
  status: 400 | 404 | 503
  constructor(status: 400 | 404 | 503) { super(status === 400 ? 'Invalid request' : status === 404 ? 'Content unavailable' : 'Service unavailable'); this.status = status }
}
const sitePattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

export function parsePublicQuery(url: string, allowed: string): { siteId: string; pathname: string } {
  const params = new URL(url).searchParams
  if ([...params.keys()].some(key => !['siteId', 'pathname'].includes(key)) || params.getAll('siteId').length !== 1 || params.getAll('pathname').length !== 1) throw new PublicReadError(400)
  const siteId = params.get('siteId')!, raw = params.get('pathname')!
  if (!sitePattern.test(siteId) || siteId.length > 64) throw new PublicReadError(400)
  let pathname: string
  try { pathname = normalizePathname(raw) } catch { throw new PublicReadError(400) }
  if (!allowed) throw new PublicReadError(503)
  if (!allowed.split(',').map(value => value.trim()).includes(siteId)) throw new PublicReadError(404)
  return { siteId, pathname }
}
