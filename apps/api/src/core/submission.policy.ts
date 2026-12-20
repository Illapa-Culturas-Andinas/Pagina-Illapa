import { FixedWindowLimiter } from '@platform/kernel/rate-limit'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { ApiConfig } from './config.js'
import { ApiFault } from './fault.js'
import type { Hasher } from './hasher.js'

const idempotency = /^[a-zA-Z0-9_-]{16,128}$/

/**
 * Controles de un envío público ya recibido (consultas y libro de reclamaciones): sitio
 * permitido, campo trampa vacío y clave de idempotencia. Devuelve la clave.
 */
export function submissionKey(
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
 * Puerta de los formularios públicos, antes de leer el cuerpo: origen permitido, límite de
 * peticiones por instancia y respuesta a la consulta previa del navegador (CORS).
 */
export function installSubmissionGate(
  server: FastifyInstance,
  config: ApiConfig,
  hasher: Hasher | null,
  paths: string[],
) {
  // Ventanas por proceso, con tope de claves y sin guardar la IP: la clave es su huella.
  const limiter = new FixedWindowLimiter({ limit: config.rateLimit })
  server.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff')
    if (!paths.includes(request.url.split('?')[0])) return
    // La lectura del panel no viene de un navegador: la protege su token, no el origen.
    if (request.method === 'GET') return
    const fail = (code: string, status: number) => reply.code(status).send({ code })
    if (!config.enabled || !hasher || !config.sites.length || !config.origins.length)
      return fail('capture_disabled', 503)
    const origin = request.headers.origin
    if (!origin || !config.origins.includes(origin)) return fail('origin_denied', 403)
    reply.header('Access-Control-Allow-Origin', origin).header('Vary', 'Origin')
    if (!limiter.allow(hasher.hash(request.ip))) {
      reply.header('Retry-After', '60')
      return fail('rate_limited', 429)
    }
    if (request.method === 'OPTIONS') {
      if (request.headers['access-control-request-method'] !== 'POST') return fail('invalid_request', 400)
      const headers = String(request.headers['access-control-request-headers'] ?? '')
        .toLowerCase()
        .split(',')
        .map(h => h.trim())
        .filter(Boolean)
      if (headers.some(h => !['content-type', 'idempotency-key'].includes(h))) return fail('invalid_request', 400)
      return reply
        .header('Access-Control-Allow-Methods', 'POST')
        .header('Access-Control-Allow-Headers', 'Content-Type, Idempotency-Key')
        .code(204)
        .send()
    }
  })
}
