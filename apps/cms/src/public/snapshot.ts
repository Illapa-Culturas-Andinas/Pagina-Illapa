import type { ReadCache } from './read-cache'
import { sql } from '@payloadcms/db-postgres'
import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { withinDeadline } from './deadline'
import { PublicReadError } from './query'

export type PublicContext = { payload: Payload; req: PayloadRequest; db: Payload['db']['drizzle']; checkBudget: () => Promise<void>
  /** Applies the read budget to work a statement timeout cannot cancel, so a
   * stalled filesystem call still rolls back and releases the connection. */
  bounded: <T>(work: Promise<T>) => Promise<T>
  /** Set only by the image route: canonical URL to media identity, never exposed. */
  images?: Map<string, string>
  /** HU-04 · Set only by the draft preview: signs image URLs and reports how many
   * media the draft uses that are not published yet. Never set on public reads. */
  preview?: { sign: (mediaId: string, variant: string) => string; unpublishedMedia: number }
  readCache?: ReadCache }
export const publicReadBudgetMs = 8000

/** Owner migration reconciliation may reuse its transaction before cutover.
 * It never commits it; HTTP readers still own their bounded MVCC snapshot. */
export function transactionReadContext(payload: Payload, req: PayloadRequest, db: Payload['db']['drizzle']): PublicContext {
  return { payload, req, db, checkBudget: async () => {}, bounded: work => work }
}

export async function publicSnapshot<T>(payload: Payload, read: (ctx: PublicContext) => Promise<T>, context?: PublicContext) {
  if (context) return read(context)
  const deadline = Date.now() + publicReadBudgetMs
  return withinDeadline(attempts(payload, read, deadline), deadline)
}

async function attempts<T>(payload: Payload, read: (ctx: PublicContext) => Promise<T>, deadline: number) {
  // A concurrent publication can invalidate a row lock in a repeatable-read
  // snapshot. Retry the entire read with a fresh snapshot, never a partial DTO.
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
    let configuredTimeout: number | undefined
    const checkBudget = async () => {
      const remaining = deadline - Date.now()
      if (remaining <= 0) throw new PublicReadError(503)
      // A canceled statement leaves the transaction available for rollback;
      // transaction_timeout instead kills the pooled client connection.
      const timeout = Math.min(4000, remaining)
      if (timeout !== configuredTimeout) {
        await db.execute(sql`SELECT set_config('statement_timeout', ${String(timeout)}, true)`)
        configuredTimeout = timeout
      }
    }
    await checkBudget()
    const result = await read({ payload, req, db, checkBudget, bounded: work => withinDeadline(work, deadline) })
    if (Date.now() >= deadline) throw new PublicReadError(503)
    await payload.db.commitTransaction(transactionID)
    return result
  } catch (error) {
    // A failed rollback must not replace the cause: 40001 still has to retry.
    try { await payload.db.rollbackTransaction(transactionID) }
    catch { payload.logger.warn({ msg: 'Public read rollback failed' }) }
    throw error
  }
}
