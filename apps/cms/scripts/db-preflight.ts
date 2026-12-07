import { getPayload } from 'payload'
import config from '../src/payload.config'
import { reportCliFailure } from '../src/logging/safeLogger'

async function main(): Promise<void> {
  const payload = await getPayload({ config })
  try {
    const result = await payload.db.pool.query<{ table_name: string }>(
      // information_schema hides tables owned by another role without grants.
      // A migration owner must still detect that pre-existing data and stop.
      "SELECT c.relname AS table_name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.relname",
    )
    const tables = result.rows.map(row => row.table_name)
    if (tables.filter(name => name !== 'payload_migrations').length === 0) {
      console.log('EMPTY: initial migrations may run after confirming the target and backup policy.')
    } else {
      const tracked = tables.includes('payload_migrations')
        ? await payload.db.pool.query<{ name: string }>('SELECT name FROM payload_migrations ORDER BY id')
        : { rows: [] }
      if (!tracked.rows.some(row => row.name === '20261117_175051')) {
        throw new Error('UNTRACKED EXISTING SCHEMA: do not migrate, push, down or fabricate migration records. Follow docs/runbooks/POSTGRESQL.md; original database must remain intact.')
      }
      console.log('TRACKED: review migrate:status, a schema-only dump and a restored clone before applying pending migrations. This check does not certify schema equivalence.')
      console.log(JSON.stringify({ tables, migrations: tracked.rows.map(row => row.name) }))
    }
  } finally {
    await payload.destroy()
  }
}
await main().catch(error => reportCliFailure('Database preflight failed; see docs/runbooks/POSTGRESQL.md', error))
