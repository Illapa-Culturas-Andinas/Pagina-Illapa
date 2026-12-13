import assert from 'node:assert/strict'
import type { Payload } from 'payload'

/** A separate owner connection for DDL and synthetic fixture setup only. */
export function fixtureOwnerPool(payload: Payload) {
  const connectionString = process.env.CMS_TEST_OWNER_DATABASE_URL
  if (!connectionString) return payload.db.pool
  const main = new URL(process.env.DATABASE_URL ?? '')
  const owner = new URL(connectionString)
  assert.match(main.pathname, /^\/illapa_(ter10|editorial|ter45)_test$/)
  assert.equal(owner.username, 'illapa_owner')
  assert.equal(owner.host, main.host)
  assert.equal(owner.pathname, main.pathname)
  const { pg } = payload.db as unknown as { pg: { Pool: new (options: { connectionString: string; max: number }) => typeof payload.db.pool } }
  return new pg.Pool({ connectionString, max: 2 })
}

/** Fabricate controlled media states without opening the runtime role's DDL privileges. */
type Client = { query: (text: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>; release: () => void }
type Pool = { connect: () => Promise<unknown> }

export async function ownerFixture<T>(pool: Pool, run: (client: Client) => Promise<T>): Promise<T> {
  const client = await pool.connect() as Client
  try {
    await client.query('BEGIN')
    await client.query('ALTER TABLE media DISABLE TRIGGER illapa_media_authority, DISABLE TRIGGER illapa_media_transition_evidence')
    await client.query('ALTER TABLE media_withdrawals DISABLE TRIGGER illapa_media_withdrawal_authority')
    const result = await run(client)
    await client.query('ALTER TABLE media ENABLE TRIGGER illapa_media_authority, ENABLE TRIGGER illapa_media_transition_evidence')
    await client.query('ALTER TABLE media_withdrawals ENABLE TRIGGER illapa_media_withdrawal_authority')
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
