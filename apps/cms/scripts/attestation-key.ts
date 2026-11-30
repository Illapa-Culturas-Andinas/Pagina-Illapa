/** TER-34 · Installs (or retires) the application attestation key in the database
 * vault. Run as the schema owner, never as the runtime role, after `migrate`, after
 * a restore and during rotation (docs/security/DATABASE_ROLES.md):
 *
 *   DATABASE_URL=<illapa_owner> ILLAPA_ATTESTATION_KEY_ID=... ILLAPA_ATTESTATION_KEY=... pnpm --filter @illapa/cms attestation:key
 *   DATABASE_URL=<illapa_owner> ILLAPA_ATTESTATION_KEY_ID=<current> ILLAPA_ATTESTATION_KEY=<current> \
 *     ILLAPA_ATTESTATION_RETIRE_KEY_ID=<old key id> pnpm --filter @illapa/cms attestation:key
 *
 * `payload run` drops command line arguments, so the id to retire travels in the
 * environment. Retiring also requires the pair the CMS signs with, so that key
 * cannot be retired by omission. Success is reported only for the operation
 * actually performed.
 * The key travels as a bound parameter; it is never printed or logged here.
 */
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { reportCliFailure } from '../src/logging/safeLogger'
import { attestationKey } from '../src/operations/attestation'

async function main(): Promise<void> {
  const retire = process.env.ILLAPA_ATTESTATION_RETIRE_KEY_ID
  const key = attestationKey()
  if (retire !== undefined && !/^[A-Za-z0-9_-]{1,32}$/.test(retire)) throw new Error('ILLAPA_ATTESTATION_RETIRE_KEY_ID is malformed')
  if (!key) throw new Error('Set ILLAPA_ATTESTATION_KEY_ID and ILLAPA_ATTESTATION_KEY (32-64 random bytes, hex)')
  if (retire === key.id) throw new Error('Refusing to retire the key this environment signs with')
  const payload = await getPayload({ config })
  try {
    if (retire !== undefined) {
      // Raises unless that id was active.
      await payload.db.pool.query('SELECT illapa_retire_attestation_key($1)', [retire])
      console.log(`Attestation key ${retire} retired`)
    } else {
      await payload.db.pool.query('SELECT illapa_install_attestation_key($1, $2)', [key.id, key.secret.toString('hex')])
      console.log(`Attestation key ${key.id} installed`)
    }
  } finally {
    await payload.destroy()
  }
}
await main().catch(error => reportCliFailure('Attestation key provisioning failed; see docs/security/DATABASE_ROLES.md', error))
