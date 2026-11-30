/** TER-34 · Installs (or retires) the application attestation key in the database
 * vault. Run as the schema owner, never as the runtime role, after `migrate`, after
 * a restore and during rotation (docs/security/DATABASE_ROLES.md):
 *
 *   DATABASE_URL=<illapa_owner> ILLAPA_ATTESTATION_KEY_ID=... ILLAPA_ATTESTATION_KEY=... pnpm --filter @illapa/cms attestation:key
 *   DATABASE_URL=<illapa_owner> pnpm --filter @illapa/cms attestation:key --retire <old key id>
 *
 * The key travels as a bound parameter; it is never printed or logged here.
 */
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { reportCliFailure } from '../src/logging/safeLogger'
import { attestationKey } from '../src/operations/attestation'

async function main(): Promise<void> {
  const retire = process.argv.indexOf('--retire')
  const key = attestationKey()
  if (retire < 0 && !key) throw new Error('Set ILLAPA_ATTESTATION_KEY_ID and ILLAPA_ATTESTATION_KEY (32-64 random bytes, hex)')
  const payload = await getPayload({ config })
  try {
    if (retire >= 0) {
      const id = process.argv[retire + 1]
      if (key && id === key.id) throw new Error('Refusing to retire the key this environment signs with')
      await payload.db.pool.query('SELECT illapa_retire_attestation_key($1)', [id])
      console.log(`Attestation key ${id} retired`)
    } else if (key) {
      await payload.db.pool.query('SELECT illapa_install_attestation_key($1, $2)', [key.id, key.secret.toString('hex')])
      console.log(`Attestation key ${key.id} installed`)
    }
  } finally {
    await payload.destroy()
  }
}
await main().catch(error => reportCliFailure('Attestation key provisioning failed; see docs/security/DATABASE_ROLES.md', error))
