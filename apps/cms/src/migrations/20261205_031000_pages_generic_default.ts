import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

/** ADR-007 · Default page kind 'generic' at the database level (TER-10).
 *
 * 20261205_025941 adds the enum value; PostgreSQL only allows using it after that
 * transaction commits, so the default lives in this separate migration. It aligns
 * the schema with the Payload snapshot and with the application default.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "pages" ALTER COLUMN "page_kind" SET DEFAULT 'generic';
  ALTER TABLE "_pages_v" ALTER COLUMN "version_page_kind" SET DEFAULT 'generic';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  ALTER TABLE "pages" ALTER COLUMN "page_kind" DROP DEFAULT;
  ALTER TABLE "_pages_v" ALTER COLUMN "version_page_kind" DROP DEFAULT;`)
}
