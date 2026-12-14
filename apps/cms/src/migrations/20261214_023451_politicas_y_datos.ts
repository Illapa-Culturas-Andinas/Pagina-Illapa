import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_templates_slots_component" ADD VALUE 'data-list';
  CREATE TABLE "pages_blocks_data_list_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"value" varchar
  );
  
  CREATE TABLE "pages_blocks_data_list" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_path" text NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"heading" varchar,
  	"slot_id" varchar,
  	"hidden" boolean DEFAULT false,
  	"block_name" varchar
  );
  
  CREATE TABLE "_pages_v_blocks_data_list_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"value" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_pages_v_blocks_data_list" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_path" text NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"heading" varchar,
  	"slot_id" varchar,
  	"hidden" boolean DEFAULT false,
  	"_uuid" varchar,
  	"block_name" varchar
  );
  
  CREATE TABLE "settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"editors_can_edit_templates" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "pages" ADD COLUMN "review_requested" boolean DEFAULT false;
  ALTER TABLE "_pages_v" ADD COLUMN "version_review_requested" boolean DEFAULT false;
  ALTER TABLE "sites" ADD COLUMN "legal_name" varchar;
  ALTER TABLE "sites" ADD COLUMN "require_review" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_data_list_items" ADD CONSTRAINT "pages_blocks_data_list_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages_blocks_data_list"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_blocks_data_list" ADD CONSTRAINT "pages_blocks_data_list_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_data_list_items" ADD CONSTRAINT "_pages_v_blocks_data_list_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v_blocks_data_list"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_data_list" ADD CONSTRAINT "_pages_v_blocks_data_list_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "pages_blocks_data_list_items_order_idx" ON "pages_blocks_data_list_items" USING btree ("_order");
  CREATE INDEX "pages_blocks_data_list_items_parent_id_idx" ON "pages_blocks_data_list_items" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_data_list_order_idx" ON "pages_blocks_data_list" USING btree ("_order");
  CREATE INDEX "pages_blocks_data_list_parent_id_idx" ON "pages_blocks_data_list" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_data_list_path_idx" ON "pages_blocks_data_list" USING btree ("_path");
  CREATE INDEX "_pages_v_blocks_data_list_items_order_idx" ON "_pages_v_blocks_data_list_items" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_data_list_items_parent_id_idx" ON "_pages_v_blocks_data_list_items" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_data_list_order_idx" ON "_pages_v_blocks_data_list" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_data_list_parent_id_idx" ON "_pages_v_blocks_data_list" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_data_list_path_idx" ON "_pages_v_blocks_data_list" USING btree ("_path");
  CREATE INDEX "pages_review_requested_idx" ON "pages" USING btree ("review_requested");
  CREATE INDEX "_pages_v_version_version_review_requested_idx" ON "_pages_v" USING btree ("version_review_requested");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages_blocks_data_list_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_blocks_data_list" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_blocks_data_list_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_blocks_data_list" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "settings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "pages_blocks_data_list_items" CASCADE;
  DROP TABLE "pages_blocks_data_list" CASCADE;
  DROP TABLE "_pages_v_blocks_data_list_items" CASCADE;
  DROP TABLE "_pages_v_blocks_data_list" CASCADE;
  DROP TABLE "settings" CASCADE;
  ALTER TABLE "templates_slots" ALTER COLUMN "component" SET DATA TYPE text;
  DROP TYPE "public"."enum_templates_slots_component";
  CREATE TYPE "public"."enum_templates_slots_component" AS ENUM('hero', 'rich-text', 'stats', 'logos', 'features', 'page-cards', 'cta', 'tour-facts', 'list', 'itinerary', 'includes', 'gallery', 'faq', 'image', 'contact', 'testimonials', 'pricing', 'map', 'video', 'table');
  ALTER TABLE "templates_slots" ALTER COLUMN "component" SET DATA TYPE "public"."enum_templates_slots_component" USING "component"::"public"."enum_templates_slots_component";
  DROP INDEX "pages_review_requested_idx";
  DROP INDEX "_pages_v_version_version_review_requested_idx";
  ALTER TABLE "pages" DROP COLUMN "review_requested";
  ALTER TABLE "_pages_v" DROP COLUMN "version_review_requested";
  ALTER TABLE "sites" DROP COLUMN "legal_name";
  ALTER TABLE "sites" DROP COLUMN "require_review";`)
}
