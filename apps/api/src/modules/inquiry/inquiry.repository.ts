import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { IdempotencyConflict } from '../../core/database.js'
import type { Hasher } from '../../core/hasher.js'
import type { Inquiry, InquiryItem } from './inquiry.contract.js'

export class InquiryRepository {
  constructor(
    private readonly pool: Pool,
    private readonly hasher: Hasher,
  ) {}

  async capture(body: Inquiry, key: string, partner?: string): Promise<string> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const id = randomUUID()
      // Fixed order canonicalization: JSON object property order is not part of identity.
      const { source } = body
      const canonical = JSON.stringify([
        body.siteId,
        body.name,
        body.email,
        body.message,
        body.website,
        ...(source ? [source.path, source.title, source.tour] : []),
      ])
      const hash = this.hasher.hash(canonical)
      const inserted = await client.query(
        'INSERT INTO inquiry.requests(id,site_id,key_hash,body_hash,payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT(site_id,key_hash) DO NOTHING RETURNING id',
        [id, body.siteId, this.hasher.hash(key), hash, JSON.stringify({ ...body, partner })],
      )
      let result = id
      if (inserted.rowCount === 0) {
        const existing = await client.query(
          'SELECT id,body_hash FROM inquiry.requests WHERE site_id=$1 AND key_hash=$2',
          [body.siteId, this.hasher.hash(key)],
        )
        if (existing.rows[0].body_hash !== hash) throw new IdempotencyConflict()
        result = existing.rows[0].id
      } else {
        await client.query('INSERT INTO inquiry.outbox(id) VALUES($1)', [id])
        await client.query("INSERT INTO inquiry.events(inquiry_id,state,attempt) VALUES($1,'pending',0)", [id])
      }
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  /** Consultas recibidas, de la más reciente a la más antigua. Lo que escribió la persona y desde qué página. */
  async list(siteId: string | undefined, limit: number): Promise<InquiryItem[]> {
    const result = await this.pool.query(
      `SELECT id, site_id, payload, created_at FROM inquiry.requests WHERE ($1::text IS NULL OR site_id = $1) ORDER BY created_at DESC LIMIT $2`,
      [siteId ?? null, limit],
    )
    return result.rows.map(row => ({
      id: row.id,
      siteId: row.site_id,
      name: row.payload.name,
      email: row.payload.email,
      message: row.payload.message,
      ...(row.payload.source ? { source: row.payload.source } : {}),
      ...(row.payload.partner ? { partner: row.payload.partner } : {}),
      createdAt: new Date(row.created_at).toISOString(),
    }))
  }

  /** Borra una consulta (y su rastro de entrega). Devuelve si existía. */
  async remove(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM inquiry.requests WHERE id = $1', [id])
    return (result.rowCount ?? 0) > 0
  }

  async purge(retentionDays?: number): Promise<number> {
    if (retentionDays === undefined) return 0
    if (!Number.isSafeInteger(retentionDays) || retentionDays < 1) throw new Error('Invalid retention')
    // La retención nunca borra en silencio lo pendiente, lo que se reintenta ni lo fallido.
    const result = await this.pool.query(
      `DELETE FROM inquiry.requests r USING inquiry.outbox o
      WHERE r.id=o.id AND o.state='delivered' AND o.updated_at < now()-($1 * interval '1 day')`,
      [retentionDays],
    )
    return result.rowCount ?? 0
  }
}
