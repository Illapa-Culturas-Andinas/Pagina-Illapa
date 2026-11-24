import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { reconcileStorage } from './storage'

export async function reconcileMedia(payload: Payload, apply: boolean) {
  return payload.db.drizzle.transaction(async db => {
    // The lock is acquired before the manifest snapshot. Writers retain it
    // through their filesystem writes and DB commit or rollback.
    const guard = await db.execute(sql`SELECT id FROM illapa_authority_guard WHERE id=1 FOR UPDATE`)
    if (guard.rows.length !== 1) throw new Error('Media authority guard unavailable')
    const hashes = await db.execute<{ hash: string }>(sql`SELECT DISTINCT value AS hash FROM media
      CROSS JOIN LATERAL jsonb_each_text(manifest)`)
    return reconcileStorage(new Set(hashes.rows.map(row => row.hash)), apply)
  })
}
