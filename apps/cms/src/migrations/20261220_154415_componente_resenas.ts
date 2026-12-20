import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_pages_blocks_reviews_source" AS ENUM('google', 'tripadvisor');
  CREATE TYPE "public"."enum__pages_v_blocks_reviews_source" AS ENUM('google', 'tripadvisor');
  ALTER TYPE "public"."enum_templates_slots_component" ADD VALUE 'reviews';
  CREATE TABLE "pages_blocks_reviews" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_path" text NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"kicker" varchar,
  	"heading" varchar,
  	"text" varchar,
  	"source" "enum_pages_blocks_reviews_source" DEFAULT 'google',
  	"place" varchar,
  	"count" numeric DEFAULT 5,
  	"slot_id" varchar,
  	"hidden" boolean DEFAULT false,
  	"block_name" varchar
  );
  
  CREATE TABLE "_pages_v_blocks_reviews" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_path" text NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"kicker" varchar,
  	"heading" varchar,
  	"text" varchar,
  	"source" "enum__pages_v_blocks_reviews_source" DEFAULT 'google',
  	"place" varchar,
  	"count" numeric DEFAULT 5,
  	"slot_id" varchar,
  	"hidden" boolean DEFAULT false,
  	"_uuid" varchar,
  	"block_name" varchar
  );
  
  ALTER TABLE "pages_blocks_reviews" ADD CONSTRAINT "pages_blocks_reviews_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_reviews" ADD CONSTRAINT "_pages_v_blocks_reviews_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "pages_blocks_reviews_order_idx" ON "pages_blocks_reviews" USING btree ("_order");
  CREATE INDEX "pages_blocks_reviews_parent_id_idx" ON "pages_blocks_reviews" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_reviews_path_idx" ON "pages_blocks_reviews" USING btree ("_path");
  CREATE INDEX "_pages_v_blocks_reviews_order_idx" ON "_pages_v_blocks_reviews" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_reviews_parent_id_idx" ON "_pages_v_blocks_reviews" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_reviews_path_idx" ON "_pages_v_blocks_reviews" USING btree ("_path");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "pages_blocks_reviews" CASCADE;
  DROP TABLE "_pages_v_blocks_reviews" CASCADE;
  ALTER TABLE "templates_slots" ALTER COLUMN "component" SET DATA TYPE text;
  DROP TYPE "public"."enum_templates_slots_component";
  CREATE TYPE "public"."enum_templates_slots_component" AS ENUM('hero', 'rich-text', 'stats', 'logos', 'features', 'page-cards', 'cta', 'tour-facts', 'list', 'itinerary', 'includes', 'gallery', 'faq', 'image', 'contact', 'testimonials', 'pricing', 'map', 'video', 'table', 'data-list', 'team', 'campaigns');
  ALTER TABLE "templates_slots" ALTER COLUMN "component" SET DATA TYPE "public"."enum_templates_slots_component" USING "component"::"public"."enum_templates_slots_component";
  DROP TYPE "public"."enum_pages_blocks_reviews_source";
  DROP TYPE "public"."enum__pages_v_blocks_reviews_source";`)
}
