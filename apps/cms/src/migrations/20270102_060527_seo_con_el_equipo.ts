import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages" ADD COLUMN "seo_keyword" varchar;
  ALTER TABLE "pages" ADD COLUMN "team_notes" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_seo_keyword" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_team_notes" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages" DROP COLUMN "seo_keyword";
  ALTER TABLE "pages" DROP COLUMN "team_notes";
  ALTER TABLE "_pages_v" DROP COLUMN "version_seo_keyword";
  ALTER TABLE "_pages_v" DROP COLUMN "version_team_notes";`)
}
