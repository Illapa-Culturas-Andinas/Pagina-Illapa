import type { SharedLimiter } from '@platform/kernel/rate-limit'
import type { ReviewsConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import { Limits } from '../../core/limits.js'
import { log } from '../../core/log.js'
import { UpstreamError } from '../../core/upstream.js'
import type { GooglePlacesClient } from './google.client.js'
import type { ReviewsPage, ReviewsQuery } from './reviews.contract.js'
import { fromGoogle, fromTripadvisor } from './reviews.mapper.js'
import { ReviewsMemory } from './reviews.repository.js'
import type { TripadvisorClient } from './tripadvisor.client.js'

export const GOOGLE_CLIENT = Symbol('google places client')
export const TRIPADVISOR_CLIENT = Symbol('tripadvisor client')

const day = 24 * 60 * 60 * 1000

/**
 * Reseñas de un lugar, pedidas a su fuente en el momento. Solo para los lugares permitidos,
 * con un tope diario de consultas por fuente (compartido entre réplicas y a salvo de reinicios:
 * cada consulta se paga); las peticiones iguales que coinciden en el tiempo
 * comparten una sola consulta.
 */
export class ReviewsService {
  private readonly daily: SharedLimiter
  private readonly running = new Map<string, Promise<ReviewsPage>>()

  constructor(
    private readonly config: ReviewsConfig,
    private readonly google: GooglePlacesClient | null,
    private readonly tripadvisor: TripadvisorClient | null,
    private readonly memory = new ReviewsMemory(),
    limits = new Limits(),
  ) {
    this.daily = limits.limiter({ limit: config.dailyLimit, windowMs: day })
  }

  async page(query: ReviewsQuery): Promise<ReviewsPage> {
    const allowed = this.config[query.source]
    if (!allowed || !(query.source === 'google' ? this.google : this.tripadvisor))
      throw new ApiFault('reviews_off', 503)
    if (!allowed.places.includes(query.place)) throw new ApiFault('place_denied', 403)

    const key = `${query.source}:${query.place}:${query.language}:${query.count}`
    const seconds = query.source === 'tripadvisor' ? this.config.tripadvisor!.cacheSeconds : 0
    const kept = seconds ? this.memory.read(key) : undefined
    if (kept) return kept
    const running = this.running.get(key)
    if (running) return running

    const work = this.daily
      .allow(`reviews:${query.source}`)
      .then(allowed => {
        if (!allowed) throw new ApiFault('rate_limited', 429)
        return this.fetch(query)
      })
      .then(page => {
        if (seconds) this.memory.keep(key, page, seconds)
        return page
      })
      .finally(() => this.running.delete(key))
    this.running.set(key, work)
    return work
  }

  private async fetch(query: ReviewsQuery): Promise<ReviewsPage> {
    try {
      const page =
        query.source === 'google'
          ? fromGoogle(await this.google!.place(query.place, query.language), query)
          : fromTripadvisor(
              ...(await Promise.all([
                this.tripadvisor!.location(query.place, query.language),
                this.tripadvisor!.reviews(query.place, query.language, query.count),
              ])),
              query,
            )
      // La fuente respondió algo que no se entiende: mejor nada que un recuadro a medias.
      if (!page) throw new ApiFault('temporarily_unavailable', 503)
      return page
    } catch (error) {
      if (error instanceof ApiFault) throw error
      // Nunca sale el motivo ni el estado de la fuente: un 401 o 403 suyo es una clave mal puesta.
      if (error instanceof UpstreamError && error.status === 404) throw new ApiFault('not_found', 404)
      if (error instanceof UpstreamError && error.status && error.status < 500 && error.status !== 429)
        log().warn({ source: query.source, status: error.status }, 'reviews source rejected the request')
      throw new ApiFault('temporarily_unavailable', 503)
    }
  }
}
