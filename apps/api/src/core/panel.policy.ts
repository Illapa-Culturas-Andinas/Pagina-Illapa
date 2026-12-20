import { bearerToken } from '@platform/kernel/secret'
import { apiAudience, verifyToken, type TokenClaims } from '@platform/kernel/token'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { ApiConfig } from './config.js'
import { ApiFault } from './fault.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const site = /^[a-z][a-z0-9-]{1,39}$/

/**
 * Quien usa el panel se identifica con un token de minutos que el CMS firma para esa persona.
 * Devuelve sus datos; sin token válido, 403.
 */
export function assertPanel(request: FastifyRequest, config: Pick<ApiConfig, 'tokenSecret'>): TokenClaims {
  const claims = verifyToken(bearerToken(String(request.headers.authorization ?? '')), config.tokenSecret, apiAudience)
  if (!claims) throw new ApiFault('forbidden', 403)
  return claims
}

/** Lo mismo, pero solo pasa un administrador. */
export function assertAdmin(request: FastifyRequest, config: Pick<ApiConfig, 'tokenSecret'>): TokenClaims {
  const claims = assertPanel(request, config)
  if (claims.role !== 'admin') throw new ApiFault('forbidden', 403)
  return claims
}

/** Identificador de un registro en una ruta del panel. */
export function recordId(id: string): string {
  if (!uuid.test(id)) throw new ApiFault('invalid_request', 400)
  return id
}

/**
 * Lectura de un registro para el panel: solo administradores, con el filtro por sitio y el
 * tamaño de página (entre 1 y 200) ya comprobados.
 */
export async function panelList<Result>(
  request: FastifyRequest,
  config: Pick<ApiConfig, 'tokenSecret'>,
  source: { assertOpen(): void; list(siteId: string | undefined, limit: number): Promise<Result> },
  query: { siteId?: string; limit?: string },
  defaultSize: number,
): Promise<Result> {
  assertAdmin(request, config)
  source.assertOpen()
  if (query.siteId !== undefined && !site.test(query.siteId)) throw new ApiFault('invalid_request', 400)
  return source.list(query.siteId, Math.min(200, Math.max(1, Number(query.limit) || defaultSize)))
}

const panelMethods = ['GET', 'POST', 'PUT', 'DELETE']

/**
 * El navegador del panel llama a la API desde el origen del CMS: se le permite leer la respuesta
 * y se contesta su consulta previa (CORS). No lleva cookies: la identidad va en el token.
 */
export function installPanelGate(server: FastifyInstance, config: ApiConfig) {
  server.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin
    if (!origin || !config.panelOrigins.includes(origin)) return
    reply.header('Access-Control-Allow-Origin', origin).header('Vary', 'Origin')
    const asked = request.headers['access-control-request-method']
    if (request.method !== 'OPTIONS' || typeof asked !== 'string' || !panelMethods.includes(asked)) return
    return reply
      .header('Access-Control-Allow-Methods', panelMethods.join(', '))
      .header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      .header('Access-Control-Max-Age', '600')
      .code(204)
      .send()
  })
}
