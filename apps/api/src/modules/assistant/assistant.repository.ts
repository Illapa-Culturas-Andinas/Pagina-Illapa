import type { Pool } from 'pg'
import type { Action, Caller } from './assistant.contract.js'

/** Constancia de cada uso del asistente. Guarda quién y qué, nunca el texto de los mensajes. */
export class AssistantAuditRepository {
  constructor(private readonly pool: Pool) {}

  /** Anota que la petición empieza; devuelve su identificador para cerrarla después. */
  async begin(who: Caller, action: Action, conversationId?: string, pageId?: number): Promise<string> {
    const result = await this.pool.query<{ id: string }>(
      'INSERT INTO assistant.audit(user_id, role, action, conversation_id, page_id) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [who.userId, who.role, action, conversationId ?? null, pageId ?? null],
    )
    return result.rows[0].id
  }

  /** Anota cómo terminó: el estado con que se respondió, lo que tardó y si se guardó un borrador. */
  async end(id: string, status: number, durationMs: number, saved?: boolean): Promise<void> {
    await this.pool.query('UPDATE assistant.audit SET status=$2, duration_ms=$3, saved=$4 WHERE id=$1', [
      id,
      status,
      durationMs,
      saved ?? null,
    ])
  }

  /** Borra las anotaciones con más de `days` días. */
  async purge(days: number): Promise<number> {
    const result = await this.pool.query("DELETE FROM assistant.audit WHERE at < now() - $1 * interval '1 day'", [days])
    return result.rowCount ?? 0
  }
}
