import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_pages_blocks_page_cards_source" AS ENUM('manual', 'auto');
  CREATE TYPE "public"."enum_pages_blocks_page_cards_auto_from" AS ENUM('related', 'category');
  CREATE TYPE "public"."enum__pages_v_blocks_page_cards_source" AS ENUM('manual', 'auto');
  CREATE TYPE "public"."enum__pages_v_blocks_page_cards_auto_from" AS ENUM('related', 'category');
  ALTER TABLE "pages_blocks_page_cards" ADD COLUMN "source" "enum_pages_blocks_page_cards_source" DEFAULT 'manual';
  ALTER TABLE "pages_blocks_page_cards" ADD COLUMN "auto_from" "enum_pages_blocks_page_cards_auto_from" DEFAULT 'related';
  ALTER TABLE "pages_blocks_page_cards" ADD COLUMN "auto_category_id" integer;
  ALTER TABLE "pages_blocks_page_cards" ADD COLUMN "auto_template_id" integer;
  ALTER TABLE "pages_blocks_page_cards" ADD COLUMN "auto_limit" numeric DEFAULT 8;
  ALTER TABLE "pages" ADD COLUMN "byline_author" varchar;
  ALTER TABLE "pages" ADD COLUMN "byline_role" varchar;
  ALTER TABLE "pages" ADD COLUMN "byline_reviewed_at" timestamp(3) with time zone;
  ALTER TABLE "pages" ADD COLUMN "category_index" boolean DEFAULT false;
  ALTER TABLE "pages_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "_pages_v_blocks_page_cards" ADD COLUMN "source" "enum__pages_v_blocks_page_cards_source" DEFAULT 'manual';
  ALTER TABLE "_pages_v_blocks_page_cards" ADD COLUMN "auto_from" "enum__pages_v_blocks_page_cards_auto_from" DEFAULT 'related';
  ALTER TABLE "_pages_v_blocks_page_cards" ADD COLUMN "auto_category_id" integer;
  ALTER TABLE "_pages_v_blocks_page_cards" ADD COLUMN "auto_template_id" integer;
  ALTER TABLE "_pages_v_blocks_page_cards" ADD COLUMN "auto_limit" numeric DEFAULT 8;
  ALTER TABLE "_pages_v" ADD COLUMN "version_byline_author" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_byline_role" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_byline_reviewed_at" timestamp(3) with time zone;
  ALTER TABLE "_pages_v" ADD COLUMN "version_category_index" boolean DEFAULT false;
  ALTER TABLE "_pages_v_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "pages_blocks_page_cards" ADD CONSTRAINT "pages_blocks_page_cards_auto_category_id_categories_id_fk" FOREIGN KEY ("auto_category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_page_cards" ADD CONSTRAINT "pages_blocks_page_cards_auto_template_id_templates_id_fk" FOREIGN KEY ("auto_template_id") REFERENCES "public"."templates"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_page_cards" ADD CONSTRAINT "_pages_v_blocks_page_cards_auto_category_id_categories_id_fk" FOREIGN KEY ("auto_category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_page_cards" ADD CONSTRAINT "_pages_v_blocks_page_cards_auto_template_id_templates_id_fk" FOREIGN KEY ("auto_template_id") REFERENCES "public"."templates"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "pages_blocks_page_cards_auto_category_idx" ON "pages_blocks_page_cards" USING btree ("auto_category_id");
  CREATE INDEX "pages_blocks_page_cards_auto_template_idx" ON "pages_blocks_page_cards" USING btree ("auto_template_id");
  CREATE INDEX "pages_rels_categories_id_idx" ON "pages_rels" USING btree ("categories_id");
  CREATE INDEX "_pages_v_blocks_page_cards_auto_category_idx" ON "_pages_v_blocks_page_cards" USING btree ("auto_category_id");
  CREATE INDEX "_pages_v_blocks_page_cards_auto_template_idx" ON "_pages_v_blocks_page_cards" USING btree ("auto_template_id");
  CREATE INDEX "_pages_v_rels_categories_id_idx" ON "_pages_v_rels" USING btree ("categories_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages_blocks_page_cards" DROP CONSTRAINT "pages_blocks_page_cards_auto_category_id_categories_id_fk";
  
  ALTER TABLE "pages_blocks_page_cards" DROP CONSTRAINT "pages_blocks_page_cards_auto_template_id_templates_id_fk";
  
  ALTER TABLE "pages_rels" DROP CONSTRAINT "pages_rels_categories_fk";
  
  ALTER TABLE "_pages_v_blocks_page_cards" DROP CONSTRAINT "_pages_v_blocks_page_cards_auto_category_id_categories_id_fk";
  
  ALTER TABLE "_pages_v_blocks_page_cards" DROP CONSTRAINT "_pages_v_blocks_page_cards_auto_template_id_templates_id_fk";
  
  ALTER TABLE "_pages_v_rels" DROP CONSTRAINT "_pages_v_rels_categories_fk";
  
  DROP INDEX "pages_blocks_page_cards_auto_category_idx";
  DROP INDEX "pages_blocks_page_cards_auto_template_idx";
  DROP INDEX "pages_rels_categories_id_idx";
  DROP INDEX "_pages_v_blocks_page_cards_auto_category_idx";
  DROP INDEX "_pages_v_blocks_page_cards_auto_template_idx";
  DROP INDEX "_pages_v_rels_categories_id_idx";
  ALTER TABLE "pages_blocks_page_cards" DROP COLUMN "source";
  ALTER TABLE "pages_blocks_page_cards" DROP COLUMN "auto_from";
  ALTER TABLE "pages_blocks_page_cards" DROP COLUMN "auto_category_id";
  ALTER TABLE "pages_blocks_page_cards" DROP COLUMN "auto_template_id";
  ALTER TABLE "pages_blocks_page_cards" DROP COLUMN "auto_limit";
  ALTER TABLE "pages" DROP COLUMN "byline_author";
  ALTER TABLE "pages" DROP COLUMN "byline_role";
  ALTER TABLE "pages" DROP COLUMN "byline_reviewed_at";
  ALTER TABLE "pages" DROP COLUMN "category_index";
  ALTER TABLE "pages_rels" DROP COLUMN "categories_id";
  ALTER TABLE "_pages_v_blocks_page_cards" DROP COLUMN "source";
  ALTER TABLE "_pages_v_blocks_page_cards" DROP COLUMN "auto_from";
  ALTER TABLE "_pages_v_blocks_page_cards" DROP COLUMN "auto_category_id";
  ALTER TABLE "_pages_v_blocks_page_cards" DROP COLUMN "auto_template_id";
  ALTER TABLE "_pages_v_blocks_page_cards" DROP COLUMN "auto_limit";
  ALTER TABLE "_pages_v" DROP COLUMN "version_byline_author";
  ALTER TABLE "_pages_v" DROP COLUMN "version_byline_role";
  ALTER TABLE "_pages_v" DROP COLUMN "version_byline_reviewed_at";
  ALTER TABLE "_pages_v" DROP COLUMN "version_category_index";
  ALTER TABLE "_pages_v_rels" DROP COLUMN "categories_id";
  DROP TYPE "public"."enum_pages_blocks_page_cards_source";
  DROP TYPE "public"."enum_pages_blocks_page_cards_auto_from";
  DROP TYPE "public"."enum__pages_v_blocks_page_cards_source";
  DROP TYPE "public"."enum__pages_v_blocks_page_cards_auto_from";`)
}
