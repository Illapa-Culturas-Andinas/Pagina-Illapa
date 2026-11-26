import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { PublicReadError } from './query'

export type PublicContext = { payload: Payload; req: PayloadRequest; db: Payload['db']['drizzle'] }
export const publicReadBudgetMs = 8000

export async function publicSnapshot<T>(payload: Payload, read: (ctx: PublicContext) => Promise<T>) {
  // A concurrent publication can invalidate a row lock in a repeatable-read
  // snapshot. Retry the entire read with a fresh snapshot, never a partial DTO.
  const deadline = Date.now() + publicReadBudgetMs
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await once(payload, read, deadline)
    } catch (error) {
      const cause = error instanceof Error && 'cause' in error ? error.cause : undefined
      if (attempt === 2 || !cause || typeof cause !== 'object' || !('code' in cause) || cause.code !== '40001') throw error
    }
  }
  throw new PublicReadError(503)
}

async function once<T>(payload: Payload, read: (ctx: PublicContext) => Promise<T>, deadline: number) {
  if (Date.now() >= deadline) throw new PublicReadError(503)
  const req = await createLocalReq({}, payload)
  const transactionID = await payload.db.beginTransaction({ isolationLevel: 'repeatable read' })
  if (transactionID == null) throw new PublicReadError(503)
  req.transactionID = transactionID
  try {
    const db = payload.db.sessions?.[transactionID]?.db as typeof payload.db.drizzle | undefined
    if (!db) throw new PublicReadError(503)
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new PublicReadError(503)
    // PostgreSQL 17 terminates the transaction even when many individually
    // quick queries are issued. The cap is local to this public read.
    await db.execute(sql`SELECT set_config('transaction_timeout', ${String(remaining)}, true),
      set_config('statement_timeout', ${String(Math.min(4000, remaining))}, true)`)
    const result = await read({ payload, req, db })
    await payload.db.commitTransaction(transactionID)
    return result
  } catch (error) {
    // transaction_timeout may already have terminated its pooled connection.
    try { await payload.db.rollbackTransaction(transactionID) } catch { /* preserve the read failure */ }
    throw error
  }
}
