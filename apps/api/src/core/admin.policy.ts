import { bearerMatches } from '@platform/kernel/secret'
import type { FastifyRequest } from 'fastify'
import { ApiFault } from './fault.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const site = /^[a-z][a-z0-9-]{1,39}$/

/** El panel de administración se identifica con el token que comparte con el CMS; sin él, 403. */
export function assertAdmin(request: FastifyRequest, token: string | undefined): void {
  if (!bearerMatches(String(request.headers.authorization ?? ''), token)) throw new ApiFault('forbidden', 403)
}

/** Identificador de un registro en una ruta del panel. */
export function recordId(id: string): string {
  if (!uuid.test(id)) throw new ApiFault('invalid_request', 400)
  return id
}

/** Filtro por sitio y tamaño de página (entre 1 y 200) de una lectura del panel. */
export function listQuery(query: { siteId?: string; limit?: string }, defaultSize: number) {
  if (query.siteId !== undefined && !site.test(query.siteId)) throw new ApiFault('invalid_request', 400)
  return { siteId: query.siteId, limit: Math.min(200, Math.max(1, Number(query.limit) || defaultSize)) }
}
