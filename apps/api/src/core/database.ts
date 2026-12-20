import { Pool } from 'pg'
import type { ApiConfig } from './config.js'

/** El mismo envío (misma clave de idempotencia) llegó con otro contenido. */
export class IdempotencyConflict extends Error {}

export function openPool(config: ApiConfig): Pool | null {
  if (!config.enabled) return null
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 10,
    connectionTimeoutMillis: 3000,
    query_timeout: 10000,
  })
  // Un fallo de una conexión en reposo no debe salir como error sin capturar, con datos de la base.
  pool.on('error', () => {})
  return pool
}
