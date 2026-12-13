/** TER-37 · The product identity of a published tour page is unique per site,
 * the invariant `tours_site_product_identity` keeps for the Tours collection.
 * Separate from 20261207_010000_profiles because it uses the enum value `tour`
 * added there (PostgreSQL forbids it in the transaction that adds it). */
import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`CREATE UNIQUE INDEX pages_site_tour_product_identity ON pages (site_id, (profile_data->>'productIdentity'))
    WHERE page_kind = 'tour' AND profile_data ? 'productIdentity'`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`DROP INDEX pages_site_tour_product_identity`)
}
