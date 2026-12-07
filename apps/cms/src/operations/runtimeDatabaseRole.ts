import type { Payload } from 'payload'

/** The HTTP CMS must never inherit the schema owner's migration authority.
 * Payload's explicit migrate/run CLI is the separate operator job boundary. */
export async function assertRuntimeDatabaseRole(payload: Payload) {
  // Payload 3.93 removes `run` and the script name before importing the job.
  // The executable remains its official package bin.js (Next's server differs).
  const cli = process.argv.some(argument => /[\\/]payload[\\/]bin\.js$/.test(argument))
  if (process.env.PAYLOAD_MIGRATING === 'true' || cli) return
  const { rows: [role] } = await payload.db.pool.query<{ privileged: boolean }>(`SELECT
    r.rolsuper OR r.rolbypassrls OR pg_has_role(current_user,
      (SELECT relowner FROM pg_class WHERE oid = 'users'::regclass), 'MEMBER') AS privileged
    FROM pg_roles r WHERE r.rolname = current_user`)
  if (!role || role.privileged) throw new Error('CMS runtime requires a restricted non-owner database role (illapa_app); owner jobs use the explicit Payload CLI')
}
