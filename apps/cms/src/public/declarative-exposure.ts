import { sql } from '@payloadcms/db-postgres'
import type { PublicContext } from './snapshot.ts'

/** One governed exposure rule for records and declarative page profiles. */
export async function exposedVersions(ctx: PublicContext, site: number, type: string) {
  await ctx.checkBudget()
  const { rows } = await ctx.db.execute<{ id: number }>(sql`SELECT d.id FROM declarative_definitions d
    JOIN LATERAL (SELECT decision FROM declarative_exposures x WHERE x.definition_id=d.id ORDER BY x.id DESC LIMIT 1) x ON x.decision='enable'
    WHERE d.site_id=${site} AND d.key=${type}`)
  return rows.map(row => row.id)
}
