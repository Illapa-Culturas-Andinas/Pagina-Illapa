import type { FastifyInstance } from 'fastify'
import { failure, log } from '../../core/log.js'
import type { Use, UsesRepository } from './uses.repository.js'

declare module 'fastify' {
  interface FastifyRequest {
    /** Lo pone la puerta de las claves: con qué clave y desde dónde se llama. */
    use?: Pick<Use, 'keyId' | 'origin'> & { records?: number }
  }
}

/** Anota cada petición hecha con una clave cuando ya se respondió: no la retrasa ni la hace fallar. */
export function installUsesGate(server: FastifyInstance, uses: Pick<UsesRepository, 'record'> | null) {
  if (!uses) return
  server.addHook('preSerialization', (request, _reply, payload, done) => {
    const { items, item } = (payload ?? {}) as { items?: unknown; item?: { id?: unknown } }
    // Una lista entrega sus elementos; una ficha, uno. Los datos de la propia clave no cuentan.
    if (request.use) request.use.records = Array.isArray(items) ? items.length : item?.id === undefined ? 0 : 1
    done(null, payload)
  })
  server.addHook('onResponse', async (request, reply) => {
    if (!request.use) return
    const { keyId, origin, records = 0 } = request.use
    const action = `${request.method} ${request.routeOptions.url}`
    await uses
      .record({ keyId, origin, action, status: reply.statusCode, records })
      .catch((error: unknown) => log().warn(failure(error), 'key use not recorded'))
  })
}
