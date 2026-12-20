import { bearerMatches } from '@platform/kernel/secret'
import type { FastifyRequest } from 'fastify'
import { ApiFault } from './fault.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const site = /^[a-z][a-z0-9-]{1,39}$/
const idempotency = /^[a-zA-Z0-9_-]{16,128}$/

export const isUuid = (value: string) => uuid.test(value)

/**
 * El panel de administración se identifica con el token que comparte con el CMS.
 * Devuelve el almacén ya comprobado: sin token válido responde 403 y sin almacén, 503.
 */
export function requireAdmin<Store>(request: FastifyRequest, token: string | undefined, store: Store | null): Store {
  if (!bearerMatches(String(request.headers.authorization ?? ''), token)) throw new ApiFault('forbidden', 403)
  if (!store) throw new ApiFault('capture_disabled', 503)
  return store
}

/**
 * Controles comunes de un formulario público (consultas y libro de reclamaciones): sitio
 * permitido, campo trampa vacío y clave de idempotencia. Devuelve la clave.
 */
export function publicSubmission(
  request: FastifyRequest,
  body: { siteId: string; website: string },
  sites: string[],
): string {
  if (!sites.includes(body.siteId)) throw new ApiFault('site_denied', 403)
  if (body.website !== '') throw new ApiFault('invalid_request', 400)
  const key = request.headers['idempotency-key']
  if (typeof key !== 'string' || !idempotency.test(key)) throw new ApiFault('invalid_request', 400)
  return key
}

/**
 * Lectura de un registro para el panel de administración: comprueba el token, el filtro por
 * sitio y el tamaño de página (entre 1 y 200), y nunca deja salir un error del almacén.
 */
export async function adminList<Item>(
  request: FastifyRequest,
  token: string | undefined,
  store: { list(siteId: string | undefined, limit: number): Promise<Item[]> } | null,
  query: { siteId?: string; limit?: string },
  defaultSize: number,
): Promise<{ version: '1'; items: Item[] }> {
  const source = requireAdmin(request, token, store)
  if (query.siteId !== undefined && !site.test(query.siteId)) throw new ApiFault('invalid_request', 400)
  const size = Math.min(200, Math.max(1, Number(query.limit) || defaultSize))
  try {
    return { version: '1', items: await source.list(query.siteId, size) }
  } catch {
    throw new ApiFault('temporarily_unavailable', 503)
  }
}
