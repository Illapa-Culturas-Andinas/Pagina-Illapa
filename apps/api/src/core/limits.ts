import { SharedLimiter, type LimiterOptions } from '@platform/kernel/rate-limit'
import type { Pool } from 'pg'
import { failure, log } from './log.js'

/**
 * Límites de peticiones compartidos por todas las réplicas: la cuenta vive en PostgreSQL
 * (`limits.windows`). Sin base de datos, cada límite es el de su proceso.
 */
export class Limits {
  private readonly cleaner: SharedLimiter

  constructor(private readonly pool: Pool | null = null) {
    this.cleaner = this.limiter({ limit: 1 })
  }

  limiter(options: LimiterOptions): SharedLimiter {
    const pool = this.pool
    return new SharedLimiter({
      ...options,
      table: 'limits.windows',
      query: pool ? (text, values) => pool.query(text, values) : null,
      failed: error => log().warn(failure(error), 'shared limit unavailable'),
    })
  }

  /** Borra las ventanas vencidas de todos los límites. */
  async purge(): Promise<void> {
    await this.cleaner.purge()
  }
}
