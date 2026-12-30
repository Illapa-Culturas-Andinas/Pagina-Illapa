import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "media" ADD COLUMN "titles_en" varchar;
  ALTER TABLE "media" ADD COLUMN "titles_es" varchar;
  ALTER TABLE "media" ADD COLUMN "titles_pt" varchar;
  ALTER TABLE "media" ADD COLUMN "url_names_en" varchar;
  ALTER TABLE "media" ADD COLUMN "url_names_es" varchar;
  ALTER TABLE "media" ADD COLUMN "url_names_pt" varchar;
  ALTER TABLE "media" ADD COLUMN "image_id" varchar;
  ALTER TABLE "media" ADD COLUMN "variants" jsonb;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "media" DROP COLUMN "titles_en";
  ALTER TABLE "media" DROP COLUMN "titles_es";
  ALTER TABLE "media" DROP COLUMN "titles_pt";
  ALTER TABLE "media" DROP COLUMN "url_names_en";
  ALTER TABLE "media" DROP COLUMN "url_names_es";
  ALTER TABLE "media" DROP COLUMN "url_names_pt";
  ALTER TABLE "media" DROP COLUMN "image_id";
  ALTER TABLE "media" DROP COLUMN "variants";`)
}
