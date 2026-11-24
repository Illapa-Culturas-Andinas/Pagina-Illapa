import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { PublicReadError } from './query'

export type PublicContext = { payload: Payload; req: PayloadRequest; db: Payload['db']['drizzle'] }

export async function publicSnapshot<T>(payload: Payload, read: (ctx: PublicContext) => Promise<T>) {
  // A concurrent publication can invalidate a row lock in a repeatable-read
  // snapshot. Retry the entire read with a fresh snapshot, never a partial DTO.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await once(payload, read)
    } catch (error) {
      const cause = error instanceof Error && 'cause' in error ? error.cause : undefined
      if (attempt === 2 || !cause || typeof cause !== 'object' || !('code' in cause) || cause.code !== '40001') throw error
    }
  }
  throw new PublicReadError(503)
}

async function once<T>(payload: Payload, read: (ctx: PublicContext) => Promise<T>) {
  const req = await createLocalReq({}, payload)
  const transactionID = await payload.db.beginTransaction({ isolationLevel: 'repeatable read' })
  if (transactionID == null) throw new PublicReadError(503)
  req.transactionID = transactionID
  try {
    const db = payload.db.sessions?.[transactionID]?.db as typeof payload.db.drizzle | undefined
    if (!db) throw new PublicReadError(503)
    const result = await read({ payload, req, db })
    await payload.db.commitTransaction(transactionID)
    return result
  } catch (error) {
    await payload.db.rollbackTransaction(transactionID)
    throw error
  }
}
