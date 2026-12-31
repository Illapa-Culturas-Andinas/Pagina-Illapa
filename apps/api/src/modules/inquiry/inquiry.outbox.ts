import type { Pool } from 'pg'
import type { StoredInquiry } from './inquiry.contract.js'

/** Se implementa cuando ventas apruebe el destino. Debe respetar AbortSignal y no entregar dos veces el mismo id. */
export interface InquiryDelivery {
  deliver(id: string, inquiry: StoredInquiry, signal: AbortSignal): Promise<void>
}

/** Explicit single-step runner. No production adapter, timer or delivery enabled implicitly. */
export class OutboxWorker {
  constructor(
    private readonly pool: Pool,
    private readonly delivery?: InquiryDelivery,
  ) {}

  async runOne(): Promise<boolean> {
    if (!this.delivery) return false
    const client = await this.pool.connect().catch(() => {
      throw new Error('Inquiry worker unavailable')
    })
    try {
      await client.query('BEGIN')
      const selected = await client.query(`SELECT o.id,o.attempts,r.payload FROM inquiry.outbox o
        JOIN inquiry.requests r ON r.id=o.id WHERE o.state IN ('pending','retry') AND o.next_attempt_at<=now()
        ORDER BY o.next_attempt_at LIMIT 1 FOR UPDATE OF o SKIP LOCKED`)
      if (!selected.rowCount) {
        await client.query('COMMIT')
        return false
      }
      const row = selected.rows[0]
      const attempt = row.attempts + 1
      let state = 'delivered'
      const signal = AbortSignal.timeout(5000)
      try {
        await Promise.race([
          this.delivery.deliver(row.id, row.payload, signal),
          new Promise<never>((_, reject) =>
            signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true }),
          ),
        ])
      } catch {
        state = attempt >= 5 ? 'failed' : 'retry'
      }
      await client.query(
        `UPDATE inquiry.outbox SET state=$2,attempts=$3,
        next_attempt_at=now()+($4 * interval '1 second'),updated_at=now() WHERE id=$1`,
        [row.id, state, attempt, Math.min(3600, 30 * 2 ** (attempt - 1))],
      )
      await client.query('INSERT INTO inquiry.events(inquiry_id,state,attempt) VALUES($1,$2,$3)', [
        row.id,
        state,
        attempt,
      ])
      await client.query('COMMIT')
      return true
    } catch {
      await client.query('ROLLBACK').catch(() => {})
      throw new Error('Inquiry worker unavailable')
    } finally {
      client.release()
    }
  }
}
