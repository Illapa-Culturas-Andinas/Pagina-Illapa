import { type MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export interface DisposableDatabaseIdentity {
  name: string
  oid: number
  marker: string | null
}

export function matchesDisposableIdentity(identity: DisposableDatabaseIdentity, expected: string | undefined, now = Date.now()): boolean {
  if (identity.name !== expected || !/^illapa_disposable_[a-f0-9]{32}$/.test(identity.name)) return false
  try {
    const marker: unknown = JSON.parse(identity.marker || 'null')
    if (!marker || typeof marker !== 'object') return false
    const value = marker as Record<string, unknown>
    return value.purpose === 'illapa-disposable' && value.databaseOid === identity.oid &&
      typeof value.expiresAt === 'number' && value.expiresAt * 1000 > now &&
      value.expiresAt * 1000 <= now + 24 * 60 * 60 * 1000
  } catch {
    return false
  }
}

export async function assertDisposableDown(db: MigrateDownArgs['db']): Promise<void> {
  if (process.env.NODE_ENV === 'production' || process.env.ILLAPA_ALLOW_DESTRUCTIVE_DOWN !== 'disposable-only') {
    throw new Error('Destructive down denied: production or missing disposable opt-in; see recovery runbook')
  }
  // Inspect the actual transaction connection, never trust DATABASE_URL alone.
  const result = await db.execute<{ name: string; oid: number; marker: string | null }>(sql`
    SELECT datname AS name, oid::integer AS oid, shobj_description(oid, 'pg_database') AS marker
    FROM pg_database WHERE datname = current_database()
  `)
  const identity = result.rows[0]
  if (!identity || !matchesDisposableIdentity(identity, process.env.ILLAPA_DISPOSABLE_DATABASE)) {
    throw new Error('Destructive down denied: database identity or expiring disposable marker mismatch; see recovery runbook')
  }
}
