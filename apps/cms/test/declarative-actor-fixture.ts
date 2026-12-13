import assert from 'node:assert/strict'
import { attestationKey } from '../src/operations/attestation'
import { authorityActorAttestationValue } from '../src/operations/identityAttestation'

type Client = { query: (statement: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }

/** Signs synthetic SQL constraint fixtures with the same actor contract as
 * their corresponding CMS operation. Unauthenticated probes never call it. */
export async function signDeclarativeFixture(client: Client, actor: number) {
  const key = attestationKey()
  assert.ok(key)
  const { rows: [context] } = await client.query('SELECT instance, tx FROM illapa_attestation_context()')
  assert.ok(typeof context?.instance === 'string' && typeof context.tx === 'string')
  const value = authorityActorAttestationValue(key, context.instance, context.tx, actor)
  await client.query(`SELECT set_config('illapa.declarative_actor', $1, true), set_config('illapa.actor', $1, true),
    set_config('illapa.authority_actor_attestation', $2, true)`, [String(actor), value])
}
