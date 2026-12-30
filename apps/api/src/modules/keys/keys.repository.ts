import type { Pool } from 'pg'
import type { KeyItem, NewKey } from './keys.contract.js'

interface Row {
  id: string
  secret_hash: string
  name: string
  scopes: KeyItem['scopes']
  sites: string[] | null
  test: boolean
  rate_limit: number
  created_at: Date
  expires_at: Date | null
  revoked_at: Date | null
  last_used_at: Date | null
}

const item = (row: Row): KeyItem => ({
  id: row.id,
  name: row.name,
  scopes: row.scopes,
  sites: row.sites,
  test: row.test,
  rateLimit: row.rate_limit,
  createdAt: row.created_at.toISOString(),
  expiresAt: row.expires_at?.toISOString() ?? null,
  revokedAt: row.revoked_at?.toISOString() ?? null,
  lastUsedAt: row.last_used_at?.toISOString() ?? null,
})

export class KeysRepository {
  constructor(private readonly pool: Pool) {}

  async list(): Promise<KeyItem[]> {
    const { rows } = await this.pool.query<Row>('SELECT * FROM access.keys ORDER BY created_at DESC, id')
    return rows.map(item)
  }

  async create(id: string, hash: string, key: NewKey, by: string): Promise<KeyItem> {
    const { rows } = await this.pool.query<Row>(
      `INSERT INTO access.keys(id, secret_hash, name, scopes, sites, test, rate_limit, created_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() + $9::integer * interval '1 day') RETURNING *`,
      [id, hash, key.name.trim(), key.scopes, key.sites, key.test, key.rateLimit, by, key.expiresInDays],
    )
    return item(rows[0])
  }

  /** Anula una clave; `false` si no existe o ya lo estaba. */
  async revoke(id: string, by: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      'UPDATE access.keys SET revoked_at = now(), revoked_by = $2 WHERE id = $1 AND revoked_at IS NULL',
      [id, by],
    )
    return Boolean(rowCount)
  }

  /** Una clave que vale ahora mismo, con su huella. */
  async active(id: string): Promise<{ hash: string; item: KeyItem } | null> {
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM access.keys WHERE id = $1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())',
      [id],
    )
    return rows[0] ? { hash: rows[0].secret_hash, item: item(rows[0]) } : null
  }

  /** Anota el uso, como mucho una vez por minuto: no hace falta una escritura por petición. */
  async used(id: string): Promise<void> {
    await this.pool.query(
      `UPDATE access.keys SET last_used_at = now()
       WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')`,
      [id],
    )
  }
}
