import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

/** Correct databases that applied the first usage projection before the explicit
 * trailing pg_temp was restored. No data or execution privileges change. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER FUNCTION public.illapa_page_version_usage(text) SET search_path = pg_catalog, public, pg_temp`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  // A schema rollback never needs to reintroduce unsafe name resolution.
  await up({ db } as MigrateUpArgs)
}
