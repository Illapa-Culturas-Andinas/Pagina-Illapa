import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { IdempotencyConflict } from '../../core/database.js'
import type { Hasher } from '../../core/hasher.js'
import type { Claim, ClaimRecord } from './claim.contract.js'

/** Orden fijo de los campos: el orden de las propiedades del JSON no forma parte de la identidad. */
const fields: (keyof Claim)[] = [
  'siteId',
  'language',
  'firstName',
  'lastName',
  'documentType',
  'documentNumber',
  'email',
  'phone',
  'address',
  'guardian',
  'kind',
  'goodType',
  'service',
  'amount',
  'tripDate',
  'detail',
  'request',
]

const numberOf = (year: number, sequence: number) => `${year}-${String(sequence).padStart(6, '0')}`
const iso = (value: unknown) => new Date(value as string).toISOString()

type Row = {
  id: string
  year: number
  sequence: number
  payload: Claim
  created_at: string
  response: string | null
  responded_at: string | null
  mail_state: ClaimRecord['mail']
}
const recordOf = (row: Row): ClaimRecord => ({
  id: row.id,
  number: numberOf(row.year, row.sequence),
  createdAt: iso(row.created_at),
  claim: row.payload,
  ...(row.response ? { response: row.response, respondedAt: iso(row.responded_at) } : {}),
  mail: row.mail_state,
})
const columns = 'id, year, sequence, payload, created_at, response, responded_at, mail_state'

/** Un correo que el libro debe enviar: la copia de la hoja o la respuesta del proveedor. */
export type ClaimMail = { record: ClaimRecord; what: 'copy' | 'answer' }

/**
 * El libro de reclamaciones. Cada hoja recibe un número correlativo por año y no se borra;
 * la respuesta del proveedor se registra una sola vez.
 */
export class ClaimRepository {
  constructor(
    private readonly pool: Pool,
    private readonly hasher: Hasher,
  ) {}

  async capture(body: Claim, key: string): Promise<Pick<ClaimRecord, 'id' | 'number' | 'createdAt'>> {
    const keyHash = this.hasher.hash(key)
    const bodyHash = this.hasher.hash(JSON.stringify(fields.map(field => body[field] ?? null)))
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      // Tomar el número bloquea el contador hasta el final: las hojas se numeran de una en una y sin saltos.
      const counter = await client.query(
        `INSERT INTO claim.counters(year, last) VALUES (extract(year FROM now() AT TIME ZONE 'America/Lima')::int, 1)
        ON CONFLICT(year) DO UPDATE SET last = claim.counters.last + 1 RETURNING year, last`,
      )
      const { year, last } = counter.rows[0]
      // Se guarda lo que escribió la persona, sin el campo trampa ni la casilla de aceptación.
      const payload = Object.fromEntries(
        fields.flatMap(field => (body[field] === undefined ? [] : [[field, body[field]]])),
      )
      const inserted = await client.query(
        `INSERT INTO claim.records(id, site_id, year, sequence, key_hash, body_hash, payload) VALUES($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT(site_id, key_hash) DO NOTHING RETURNING id, created_at`,
        [randomUUID(), body.siteId, year, last, keyHash, bodyHash, JSON.stringify(payload)],
      )
      if (inserted.rowCount) {
        await client.query('COMMIT')
        return { id: inserted.rows[0].id, number: numberOf(year, last), createdAt: iso(inserted.rows[0].created_at) }
      }
      // Envío repetido: se deshace para no gastar un número y se devuelve la hoja que ya existe.
      await client.query('ROLLBACK')
      const existing = await client.query(
        'SELECT id, year, sequence, body_hash, created_at FROM claim.records WHERE site_id=$1 AND key_hash=$2',
        [body.siteId, keyHash],
      )
      const row = existing.rows[0]
      if (row.body_hash !== bodyHash) throw new IdempotencyConflict()
      return { id: row.id, number: numberOf(row.year, row.sequence), createdAt: iso(row.created_at) }
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }
  }

  /** Hojas registradas, de la más reciente a la más antigua. */
  async list(siteId: string | undefined, limit: number): Promise<ClaimRecord[]> {
    const result = await this.pool.query(
      `SELECT ${columns} FROM claim.records WHERE ($1::text IS NULL OR site_id = $1) ORDER BY year DESC, sequence DESC LIMIT $2`,
      [siteId ?? null, limit],
    )
    return result.rows.map(recordOf)
  }

  /** Registra la respuesta del proveedor. Solo una vez: una hoja respondida no se reescribe. */
  async answer(id: string, text: string): Promise<'ok' | 'missing' | 'answered'> {
    const updated = await this.pool.query(
      `UPDATE claim.records SET response=$2, responded_at=now(), response_mail_state='pending', mail_attempts=0, mail_next_at=now()
      WHERE id=$1 AND response IS NULL`,
      [id, text],
    )
    if (updated.rowCount) return 'ok'
    const exists = await this.pool.query('SELECT 1 FROM claim.records WHERE id=$1', [id])
    return exists.rowCount ? 'answered' : 'missing'
  }

  /**
   * Envía un correo pendiente, si lo hay. Si falla se reintenta más tarde, cada vez más
   * espaciado; tras ocho intentos queda como fallido y el panel lo muestra.
   */
  async mailOne(send: (mail: ClaimMail) => Promise<void>): Promise<boolean> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const due = await client.query(
        `SELECT ${columns}, mail_attempts FROM claim.records
        WHERE (mail_state='pending' OR response_mail_state='pending') AND mail_next_at <= now()
        ORDER BY mail_next_at LIMIT 1 FOR UPDATE SKIP LOCKED`,
      )
      if (!due.rowCount) {
        await client.query('COMMIT')
        return false
      }
      const row = due.rows[0]
      const what = row.mail_state === 'pending' ? 'copy' : 'answer'
      const column = what === 'copy' ? 'mail_state' : 'response_mail_state'
      const attempt = row.mail_attempts + 1
      let state = 'sent'
      try {
        await send({ record: recordOf(row), what })
      } catch {
        state = attempt >= 8 ? 'failed' : 'pending'
      }
      await client.query(
        `UPDATE claim.records SET ${column}=$2, mail_attempts=$3, mail_next_at=now()+($4 * interval '1 second') WHERE id=$1`,
        [
          row.id,
          state,
          state === 'pending' ? attempt : 0,
          state === 'pending' ? Math.min(3600, 30 * 2 ** (attempt - 1)) : 0,
        ],
      )
      await client.query('COMMIT')
      return true
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }
  }
}
