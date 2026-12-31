import type { Pool } from 'pg'
import type { Lead } from './leads.contract.js'

/** Desde dónde seguir, cuántos y de qué mercados (`null`, todos). */
export interface LeadsRange {
  after?: string
  limit: number
  sites: string[] | null
}

/**
 * Lectura de las consultas para otros sistemas. El cursor es la fecha en microsegundos (una `Date` de
 * JavaScript los perdería y repetiría leads) y el identificador, que desempata.
 */
export class LeadsRepository {
  constructor(private readonly pool: Pool) {}

  async after({ after, sites, limit }: LeadsRange): Promise<{ cursor: string; lead: Lead }[]> {
    const [micros, id] = after?.split('_') ?? [null, null]
    // `created_at` es la hora en que empezó la transacción, no en la que se confirmó. El margen de un minuto
    // evita que una consulta lenta aparezca detrás de un cursor ya entregado y el CRM no la vea nunca.
    const result = await this.pool.query(
      `SELECT id, site_id, payload, created_at, (extract(epoch FROM created_at) * 1000000)::bigint AS micros
       FROM inquiry.requests
       WHERE created_at < now() - interval '1 minute'
         AND ($1::text[] IS NULL OR site_id = ANY($1))
         AND ($2::bigint IS NULL
           OR (created_at, id) > (timestamptz 'epoch' + $2::bigint * interval '1 microsecond', $3::uuid))
       ORDER BY created_at, id LIMIT $4`,
      [sites, micros, id, limit],
    )
    return result.rows.map(row => ({
      cursor: `${row.micros}_${row.id}`,
      lead: {
        id: row.id,
        siteId: row.site_id,
        name: row.payload.name,
        email: row.payload.email,
        message: row.payload.message,
        source: row.payload.source ?? null,
        partner: row.payload.partner ?? null,
        createdAt: new Date(row.created_at).toISOString(),
      },
    }))
  }
}
