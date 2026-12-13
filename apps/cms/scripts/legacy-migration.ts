/** ADR-007 M2/M4 operator command (docs/runbooks/LEGACY_CONTENT_MIGRATION.md).
 * Runs with the schema owner connection only (DATABASE_URL of illapa_owner).
 *
 *   ILLAPA_LEGACY_COMMAND=plan|apply|verify|rollback ILLAPA_LEGACY_SITE=<siteId> ILLAPA_LEGACY_ACTOR=<userId> \
 *     [ILLAPA_LEGACY_REPORT=<file>] [ILLAPA_LEGACY_AUTO_ROLLBACK=false] pnpm --filter @illapa/cms legacy:migrate
 *
 * `apply` requires ILLAPA_LEGACY_CONFIRM=<siteId> (explicit approval of that site). */
import { writeFileSync } from 'node:fs'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { reportCliFailure } from '../src/logging/safeLogger'
import { applyLegacyMigration, planLegacyMigration, reconcile, rollbackLegacyMigration } from '../src/migration/legacy/runner'

const command = process.env.ILLAPA_LEGACY_COMMAND ?? ''
const siteId = process.env.ILLAPA_LEGACY_SITE ?? ''
const actorValue = process.env.ILLAPA_LEGACY_ACTOR ?? ''
const actorId = /^[1-9][0-9]*$/.test(actorValue) ? Number(actorValue) : undefined
let failed = false

async function main() {
  if (!['plan', 'apply', 'verify', 'rollback'].includes(command) || !/^[a-z0-9-]{1,64}$/.test(siteId)) {
    throw new Error('Set ILLAPA_LEGACY_COMMAND (plan|apply|verify|rollback) and ILLAPA_LEGACY_SITE')
  }
  if (['apply', 'rollback'].includes(command) && process.env.ILLAPA_LEGACY_CONFIRM !== siteId) {
    throw new Error(`Set ILLAPA_LEGACY_CONFIRM=${siteId} to confirm the ${command} of this site`)
  }
  const payload = await getPayload({ config })
  try {
    const result = command === 'plan' ? await planLegacyMigration(payload, siteId, { actorId })
      : command === 'apply' ? await applyLegacyMigration(payload, siteId, { actorId, autoRollback: process.env.ILLAPA_LEGACY_AUTO_ROLLBACK !== 'false' })
        : command === 'verify' ? await reconcile(payload, siteId)
          : await rollbackLegacyMigration(payload, siteId, { actorId })
    const text = JSON.stringify(result, null, 2)
    if (process.env.ILLAPA_LEGACY_REPORT) writeFileSync(process.env.ILLAPA_LEGACY_REPORT, text)
    console.log(text)
    failed = 'ok' in result ? !result.ok : 'phase' in result ? result.phase === 'failed' || result.rolledBack === true
      : 'issues' in result && result.issues.length > 0
  } finally {
    await payload.destroy()
  }
}
await main().catch(error => reportCliFailure('Legacy content migration failed; see docs/runbooks/LEGACY_CONTENT_MIGRATION.md', error))
// Payload's script runner resets process.exitCode after a module returns.
if (failed) process.exit(2)
