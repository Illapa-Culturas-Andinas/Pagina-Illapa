import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages_blocks_hero" ADD COLUMN "small_image_id" integer;
  ALTER TABLE "pages_blocks_cta" ADD COLUMN "small_image_id" integer;
  ALTER TABLE "_pages_v_blocks_hero" ADD COLUMN "small_image_id" integer;
  ALTER TABLE "_pages_v_blocks_cta" ADD COLUMN "small_image_id" integer;
  ALTER TABLE "categories" ADD COLUMN "small_image_id" integer;
  ALTER TABLE "pages_blocks_hero" ADD CONSTRAINT "pages_blocks_hero_small_image_id_media_id_fk" FOREIGN KEY ("small_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_cta" ADD CONSTRAINT "pages_blocks_cta_small_image_id_media_id_fk" FOREIGN KEY ("small_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_hero" ADD CONSTRAINT "_pages_v_blocks_hero_small_image_id_media_id_fk" FOREIGN KEY ("small_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_cta" ADD CONSTRAINT "_pages_v_blocks_cta_small_image_id_media_id_fk" FOREIGN KEY ("small_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "categories" ADD CONSTRAINT "categories_small_image_id_media_id_fk" FOREIGN KEY ("small_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "pages_blocks_hero_small_image_idx" ON "pages_blocks_hero" USING btree ("small_image_id");
  CREATE INDEX "pages_blocks_cta_small_image_idx" ON "pages_blocks_cta" USING btree ("small_image_id");
  CREATE INDEX "_pages_v_blocks_hero_small_image_idx" ON "_pages_v_blocks_hero" USING btree ("small_image_id");
  CREATE INDEX "_pages_v_blocks_cta_small_image_idx" ON "_pages_v_blocks_cta" USING btree ("small_image_id");
  CREATE INDEX "categories_small_image_idx" ON "categories" USING btree ("small_image_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages_blocks_hero" DROP CONSTRAINT "pages_blocks_hero_small_image_id_media_id_fk";
  
  ALTER TABLE "pages_blocks_cta" DROP CONSTRAINT "pages_blocks_cta_small_image_id_media_id_fk";
  
  ALTER TABLE "_pages_v_blocks_hero" DROP CONSTRAINT "_pages_v_blocks_hero_small_image_id_media_id_fk";
  
  ALTER TABLE "_pages_v_blocks_cta" DROP CONSTRAINT "_pages_v_blocks_cta_small_image_id_media_id_fk";
  
  ALTER TABLE "categories" DROP CONSTRAINT "categories_small_image_id_media_id_fk";
  
  DROP INDEX "pages_blocks_hero_small_image_idx";
  DROP INDEX "pages_blocks_cta_small_image_idx";
  DROP INDEX "_pages_v_blocks_hero_small_image_idx";
  DROP INDEX "_pages_v_blocks_cta_small_image_idx";
  DROP INDEX "categories_small_image_idx";
  ALTER TABLE "pages_blocks_hero" DROP COLUMN "small_image_id";
  ALTER TABLE "pages_blocks_cta" DROP COLUMN "small_image_id";
  ALTER TABLE "_pages_v_blocks_hero" DROP COLUMN "small_image_id";
  ALTER TABLE "_pages_v_blocks_cta" DROP COLUMN "small_image_id";
  ALTER TABLE "categories" DROP COLUMN "small_image_id";`)
}
