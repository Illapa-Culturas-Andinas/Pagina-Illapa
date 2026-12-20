import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { requestScope, type RequestScope } from './log.js'
import type { Telemetry } from './telemetry.js'

const requestId = /^[A-Za-z0-9_-]{8,64}$/

/** El identificador de la petición: el que trae quien llama (`X-Request-Id`), si tiene buena forma, o uno nuevo. */
export function requestIdOf(headers: Record<string, unknown>): string {
  const given = headers['x-request-id']
  return typeof given === 'string' && requestId.test(given) ? given : randomUUID()
}

/** Rutas que se consultan cada pocos segundos: se miden, pero no escriben una línea por visita. */
const quiet = ['/v1/health', '/metrics']

declare module 'fastify' {
  interface FastifyRequest {
    scope?: RequestScope
  }
}

/**
 * Lo primero que ve cada petición: recibe su identificador (que vuelve en `X-Request-Id`), su
 * registro y su traza, y al terminar deja una línea con ruta, estado y duración. De la dirección
 * solo se guarda el patrón de la ruta: nunca parámetros ni la consulta.
 */
export function installTelemetry(server: FastifyInstance, telemetry: Telemetry) {
  server.addHook('onRequest', (request, reply, done) => {
    const span = telemetry.serverSpan(request.method, request.headers)
    const trace = span?.spanContext().traceId
    request.scope = { log: trace ? request.log.child({ trace }) : request.log, span }
    void reply.header('X-Request-Id', request.id)
    requestScope.run(request.scope, done)
  })
  // Leer el cuerpo saca a la petición de su contexto: se le devuelve antes de atenderla.
  server.addHook('preHandler', (request, _reply, done) => {
    if (request.scope) requestScope.run(request.scope, done)
    else done()
  })
  server.addHook('onResponse', (request: FastifyRequest, reply, done) => {
    const route = request.routeOptions.url ?? 'unmatched'
    const status = reply.statusCode
    const ms = Math.round(reply.elapsedTime)
    telemetry.requestDone(request.scope?.span, request.method, route, status, ms)
    if (!quiet.includes(route)) {
      const line = { method: request.method, route, status, ms }
      if (status >= 500) request.scope?.log.error(line, 'request')
      else request.scope?.log.info(line, 'request')
    }
    done()
  })
}
