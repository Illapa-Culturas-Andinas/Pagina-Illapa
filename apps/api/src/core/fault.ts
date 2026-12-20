import { HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common'
import type { FastifyReply } from 'fastify'
import { IdempotencyConflict } from './database.js'
import { failure, log } from './log.js'

/** Error de la API con un código estable para el cliente; nunca lleva detalles internos. */
export class ApiFault extends HttpException {
  constructor(
    readonly code: string,
    status: number,
  ) {
    super({ code }, status)
  }
}

/** Respuesta de error: solo un código. Nunca excepciones del framework, errores de SQL ni lo enviado. */
export const faultFilter: ExceptionFilter = {
  catch(error: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>()
    const rawStatus = error instanceof HttpException ? error.getStatus() : 503
    const status = error instanceof ApiFault || [400, 403, 404, 413, 415].includes(rawStatus) ? rawStatus : 503
    // Un fallo que nadie esperaba: el cliente recibe un 503 sin detalles, pero aquí queda escrito.
    if (!(error instanceof HttpException)) log().error(failure(error), 'unhandled error')
    void reply.code(status).send({
      code: error instanceof ApiFault ? error.code : status === 503 ? 'temporarily_unavailable' : 'invalid_request',
    })
  },
}

/** Ejecuta una operación del repositorio: sus fallos salen como 503 y el conflicto de idempotencia, como 409. */
export async function stored<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof IdempotencyConflict) throw new ApiFault('idempotency_conflict', 409)
    log().error(failure(error), 'repository failed')
    throw new ApiFault('temporarily_unavailable', 503)
  }
}

/** El repositorio de un registro, o 503 si el registro de formularios está desactivado. */
export function open<Repository>(repository: Repository | null): Repository {
  if (!repository) throw new ApiFault('capture_disabled', 503)
  return repository
}
