/** TER-34 test helper. Some suites fabricate media already reviewed, published or
 * withdrawn to isolate what they test. Since 20261127_100001_db_authority only the
 * schema owner (outside the trust boundary) can do that, by disabling the media
 * authority triggers inside one transaction. These suites connect as the owner or
 * the image superuser; the runtime role cannot run this (see security.integration.ts).
 */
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
