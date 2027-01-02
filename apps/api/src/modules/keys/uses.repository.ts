import type { Pool } from 'pg'
import type { KeyUse, KeySignal } from './keys.contract.js'

/** Una petición ya respondida. `keyId` es el que traía la clave, valga o no; `null` si no tenía forma de clave. */
export interface Use {
  keyId: string | null
  origin: string
  action: string
  status: number
  records: number
}

/** De quién se leen los usos: de una persona del equipo, de una clave o, sin nada, de todos. */
export interface UsesOf {
  owner?: string
  keyId?: string
}

/** Desde cuántas veces en 24 horas algo merece que lo mire el administrador. */
const thresholds = { guessing: 20, ended_in_use: 5, denied: 20, limited: 20, bulk_leads: 500, many_origins: 5 }
/** La clave del CRM en la configuración no está en la tabla de claves. */
const configured = 'crm'
const largest = 300

/** Lo que se hace con las claves. Suma por horas y nunca guarda qué se buscó ni qué se envió. */
export class UsesRepository {
  constructor(private readonly pool: Pool) {}

  async record({ keyId, origin, action, status, records }: Use): Promise<void> {
    await this.pool.query(
      `INSERT INTO access.uses(hour, key_id, origin, action, status, records)
       VALUES (date_trunc('hour', now()),
         CASE WHEN $1 = '${configured}' THEN $1 ELSE coalesce((SELECT id FROM access.keys WHERE id = $1), '') END,
         $2, $3, $4, $5)
       ON CONFLICT (hour, key_id, origin, action, status) DO UPDATE
         SET requests = uses.requests + 1, records = uses.records + excluded.records, last_at = now()`,
      [keyId, origin, action, status, records],
    )
  }

  /** Lo hecho en los últimos días, de lo más reciente a lo más antiguo. */
  async list(days: number, { owner, keyId }: UsesOf): Promise<KeyUse[]> {
    const { rows } = await this.pool.query(
      `SELECT u.hour, u.key_id, k.name, k.owner_name, u.action, u.status, sum(u.requests)::integer AS requests,
         sum(u.records)::integer AS records, count(DISTINCT u.origin)::integer AS origins, max(u.last_at) AS last_at
       FROM access.uses u LEFT JOIN access.keys k ON k.id = u.key_id
       WHERE u.last_at > now() - $1::integer * interval '1 day'
         AND ($2::text IS NULL OR k.owner_id = $2) AND ($3::text IS NULL OR u.key_id = $3)
       GROUP BY u.hour, u.key_id, k.name, k.owner_name, u.action, u.status
       ORDER BY max(u.last_at) DESC LIMIT ${largest}`,
      [days, owner ?? null, keyId ?? null],
    )
    return rows.map(row => ({
      hour: row.hour.toISOString(),
      ...who(row),
      action: row.action,
      status: row.status,
      requests: row.requests,
      records: row.records,
      origins: row.origins,
      lastAt: row.last_at.toISOString(),
    }))
  }

  /** Lo que se sale de lo normal en las últimas 24 horas. */
  async signals({ owner }: Pick<UsesOf, 'owner'>): Promise<KeySignal[]> {
    const { rows } = await this.pool.query(
      `WITH recent AS (
         SELECT u.*, k.name, k.owner_id, k.owner_name, coalesce(k.test, false) AS test
         FROM access.uses u LEFT JOIN access.keys k ON k.id = u.key_id
         WHERE u.last_at > now() - interval '24 hours'
       ), found AS (
         SELECT 'guessing' AS kind, key_id, sum(requests) AS total, max(last_at) AS last_at
           FROM recent WHERE key_id = '' GROUP BY key_id, origin
         UNION ALL SELECT CASE status WHEN 401 THEN 'ended_in_use' WHEN 403 THEN 'denied' ELSE 'limited' END,
             key_id, sum(requests), max(last_at)
           FROM recent WHERE key_id <> '' AND status IN (401, 403, 429) GROUP BY key_id, status
         UNION ALL SELECT 'bulk_leads', key_id, sum(records), max(last_at)
           FROM recent WHERE action = 'GET /v1/leads' AND NOT test AND key_id <> '' GROUP BY key_id
         UNION ALL SELECT 'many_origins', key_id, count(DISTINCT origin), max(last_at)
           FROM recent WHERE key_id <> '' AND status < 400 GROUP BY key_id
       )
       SELECT f.kind, f.key_id, f.total::integer AS total, f.last_at, k.name, k.owner_name
       FROM found f LEFT JOIN access.keys k ON k.id = f.key_id
       WHERE f.total >= ($1::jsonb ->> f.kind)::integer AND ($2::text IS NULL OR k.owner_id = $2)
       ORDER BY f.last_at DESC LIMIT 50`,
      [JSON.stringify(thresholds), owner ?? null],
    )
    return rows.map(row => ({ kind: row.kind, ...who(row), count: row.total, lastAt: row.last_at.toISOString() }))
  }

  /** Borra lo anotado hace más de `days` días. */
  async purge(days: number): Promise<number> {
    const { rowCount } = await this.pool.query(
      "DELETE FROM access.uses WHERE last_at < now() - $1::integer * interval '1 day'",
      [days],
    )
    return rowCount ?? 0
  }
}

const who = (row: { key_id: string; name: string | null; owner_name: string | null }) => ({
  keyId: row.key_id || null,
  name: row.key_id === configured ? 'CRM' : row.name,
  owner: row.owner_name,
})
