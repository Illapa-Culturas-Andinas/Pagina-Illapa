import { randomBytes } from 'node:crypto'
import { FixedWindowLimiter } from '@platform/kernel/rate-limit'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import { Hasher } from '../../core/hasher.js'

/**
 * Quién puede leer reseñas: solo el navegador de un visitante de las webs, con un límite por
 * visitante. No es un secreto (el origen se puede falsear fuera de un navegador): impide que otro
 * sitio las incruste y, junto al tope diario del servicio, acota lo que se paga a cada fuente.
 */
export class ReviewsPolicy {
  private readonly limiter: FixedWindowLimiter
  // La clave del límite es una huella de la IP con un secreto que solo vive en este proceso.
  private readonly hasher = new Hasher(randomBytes(32).toString('hex'))

  constructor(private readonly config: Pick<ApiConfig, 'origins' | 'rateLimit'>) {
    this.limiter = new FixedWindowLimiter({ limit: config.rateLimit })
  }

  admit(request: FastifyRequest, reply: FastifyReply): void {
    // Las condiciones de las dos fuentes prohíben que un buscador indexe las reseñas.
    void reply.header('X-Robots-Tag', 'noindex, nofollow').header('Vary', 'Origin')
    const origin = request.headers.origin
    if (!origin || !this.config.origins.includes(origin)) throw new ApiFault('origin_denied', 403)
    void reply.header('Access-Control-Allow-Origin', origin)
    if (!this.limiter.allow(this.hasher.hash(request.ip))) {
      void reply.header('Retry-After', '60')
      throw new ApiFault('rate_limited', 429)
    }
  }
}
