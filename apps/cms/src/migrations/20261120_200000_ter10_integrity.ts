import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

// Every branch returns a Boolean, including NULL evidence. The original CHECK
// accepted UNKNOWN. Keep initial publications and unchanged paths legitimate.
const evidence = sql`(old_pathname IS NULL OR old_pathname = pathname OR (
  reason IS NOT NULL AND reason ~ '[^[:space:]]'
  AND decision IS NOT NULL AND decision IN ('replace', 'redirect-proposal')
  AND note IS NOT NULL AND note ~ '[^[:space:]]'
))`

export async function up({ db }: MigrateUpArgs) {
  // Payload owns the migration transaction. Hold the table lock between the
  // historical preflight and replacement so a writer cannot insert into a gap.
  await db.execute(sql`LOCK TABLE route_events IN ACCESS EXCLUSIVE MODE`)
  const incompatible = await db.execute<{ count: string }>(sql`SELECT count(*)::text AS count FROM route_events WHERE NOT ${evidence}`)
  if (incompatible.rows[0]?.count !== '0') {
    // A plain, non-sensitive message also survives the CLI's SQL-error redaction.
    throw new Error(`TER-10 migration blocked: ${incompatible.rows[0]?.count ?? 'unknown'} route_events lack required URL-change evidence. See docs/runbooks/ROUTE_EVIDENCE_MIGRATION.md. Preserve immutable events; investigate on a restored clone and obtain an approved recovery plan. Do not UPDATE, DELETE or disable audit triggers.`)
  }
  await db.execute(sql`
    ALTER TABLE route_events
      DROP CONSTRAINT route_events_check,
      ADD CONSTRAINT route_events_change_evidence_check CHECK ${evidence};
  `)
}

/** Schema-only reversal for an attested disposable rehearsal; retains every
 * event and immutable trigger. Production recovery uses a reviewed forward fix
 * or a verified backup, never an automatic downgrade to the weaker policy.
 */
export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`
    ALTER TABLE route_events
      DROP CONSTRAINT route_events_change_evidence_check,
      ADD CONSTRAINT route_events_check CHECK (
        old_pathname IS NULL OR old_pathname = pathname OR
        (length(trim(reason)) > 0 AND decision IS NOT NULL AND length(trim(note)) > 0)
      );
  `)
}
