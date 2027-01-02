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
  owner_id: string | null
  owner_name: string | null
}

/** Persona del equipo que crea una clave para su propio trabajo. */
export interface Owner {
  id: string
  name: string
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
  owner: row.owner_name,
})

export class KeysRepository {
  constructor(private readonly pool: Pool) {}

  /** Todas las claves o, con `owner`, solo las de esa persona. */
  async list(owner?: string): Promise<KeyItem[]> {
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM access.keys WHERE $1::text IS NULL OR owner_id = $1 ORDER BY created_at DESC, id',
      [owner ?? null],
    )
    return rows.map(item)
  }

  async create(id: string, hash: string, key: NewKey, by: string, owner?: Owner): Promise<KeyItem> {
    const { rows } = await this.pool.query<Row>(
      `INSERT INTO access.keys(id, secret_hash, name, scopes, sites, test, rate_limit, created_by, expires_at,
         owner_id, owner_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() + $9::integer * interval '1 day', $10, $11) RETURNING *`,
      [
        id,
        hash,
        key.name.trim(),
        key.scopes,
        key.sites,
        key.test,
        key.rateLimit,
        by,
        key.expiresInDays,
        owner?.id ?? null,
        owner?.name ?? null,
      ],
    )
    return item(rows[0])
  }

  /** Anula una clave; `false` si no existe, ya lo estaba o no es de `owner`. */
  async revoke(id: string, by: string, owner?: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `UPDATE access.keys SET revoked_at = now(), revoked_by = $2
       WHERE id = $1 AND revoked_at IS NULL AND ($3::text IS NULL OR owner_id = $3)`,
      [id, by, owner ?? null],
    )
    return Boolean(rowCount)
  }

  /** Anula todas las claves de una persona, cuando deja de poder usar la API. */
  async revokeOf(owner: string, by: string): Promise<number> {
    const { rowCount } = await this.pool.query(
      'UPDATE access.keys SET revoked_at = now(), revoked_by = $2 WHERE owner_id = $1 AND revoked_at IS NULL',
      [owner, by],
    )
    return rowCount ?? 0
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
