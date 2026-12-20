import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_templates_slots_component" ADD VALUE 'campaigns';
  CREATE TABLE "pages_blocks_campaigns_items_included" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"text" varchar
  );
  
  CREATE TABLE "pages_blocks_campaigns_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"name" varchar,
  	"badge" varchar,
  	"destinations" varchar,
  	"days" numeric,
  	"nights" numeric,
  	"departure" timestamp(3) with time zone,
  	"price" numeric,
  	"currency" varchar DEFAULT 'USD',
  	"modality" varchar,
  	"availability" varchar,
  	"rating" numeric,
  	"primary_label" varchar,
  	"primary_url" varchar,
  	"secondary_label" varchar,
  	"secondary_url" varchar
  );
  
  CREATE TABLE "pages_blocks_campaigns" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_path" text NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"kicker" varchar,
  	"heading" varchar,
  	"text" varchar,
  	"slot_id" varchar,
  	"hidden" boolean DEFAULT false,
  	"block_name" varchar
  );
  
  CREATE TABLE "_pages_v_blocks_campaigns_items_included" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"text" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_pages_v_blocks_campaigns_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"name" varchar,
  	"badge" varchar,
  	"destinations" varchar,
  	"days" numeric,
  	"nights" numeric,
  	"departure" timestamp(3) with time zone,
  	"price" numeric,
  	"currency" varchar DEFAULT 'USD',
  	"modality" varchar,
  	"availability" varchar,
  	"rating" numeric,
  	"primary_label" varchar,
  	"primary_url" varchar,
  	"secondary_label" varchar,
  	"secondary_url" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_pages_v_blocks_campaigns" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_path" text NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"kicker" varchar,
  	"heading" varchar,
  	"text" varchar,
  	"slot_id" varchar,
  	"hidden" boolean DEFAULT false,
  	"_uuid" varchar,
  	"block_name" varchar
  );
  
  ALTER TABLE "pages_blocks_campaigns_items_included" ADD CONSTRAINT "pages_blocks_campaigns_items_included_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages_blocks_campaigns_items"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_blocks_campaigns_items" ADD CONSTRAINT "pages_blocks_campaigns_items_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_campaigns_items" ADD CONSTRAINT "pages_blocks_campaigns_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages_blocks_campaigns"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_blocks_campaigns" ADD CONSTRAINT "pages_blocks_campaigns_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_campaigns_items_included" ADD CONSTRAINT "_pages_v_blocks_campaigns_items_included_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v_blocks_campaigns_items"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_campaigns_items" ADD CONSTRAINT "_pages_v_blocks_campaigns_items_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_campaigns_items" ADD CONSTRAINT "_pages_v_blocks_campaigns_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v_blocks_campaigns"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_campaigns" ADD CONSTRAINT "_pages_v_blocks_campaigns_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "pages_blocks_campaigns_items_included_order_idx" ON "pages_blocks_campaigns_items_included" USING btree ("_order");
  CREATE INDEX "pages_blocks_campaigns_items_included_parent_id_idx" ON "pages_blocks_campaigns_items_included" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_campaigns_items_order_idx" ON "pages_blocks_campaigns_items" USING btree ("_order");
  CREATE INDEX "pages_blocks_campaigns_items_parent_id_idx" ON "pages_blocks_campaigns_items" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_campaigns_items_image_idx" ON "pages_blocks_campaigns_items" USING btree ("image_id");
  CREATE INDEX "pages_blocks_campaigns_order_idx" ON "pages_blocks_campaigns" USING btree ("_order");
  CREATE INDEX "pages_blocks_campaigns_parent_id_idx" ON "pages_blocks_campaigns" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_campaigns_path_idx" ON "pages_blocks_campaigns" USING btree ("_path");
  CREATE INDEX "_pages_v_blocks_campaigns_items_included_order_idx" ON "_pages_v_blocks_campaigns_items_included" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_campaigns_items_included_parent_id_idx" ON "_pages_v_blocks_campaigns_items_included" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_campaigns_items_order_idx" ON "_pages_v_blocks_campaigns_items" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_campaigns_items_parent_id_idx" ON "_pages_v_blocks_campaigns_items" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_campaigns_items_image_idx" ON "_pages_v_blocks_campaigns_items" USING btree ("image_id");
  CREATE INDEX "_pages_v_blocks_campaigns_order_idx" ON "_pages_v_blocks_campaigns" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_campaigns_parent_id_idx" ON "_pages_v_blocks_campaigns" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_campaigns_path_idx" ON "_pages_v_blocks_campaigns" USING btree ("_path");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "pages_blocks_campaigns_items_included" CASCADE;
  DROP TABLE "pages_blocks_campaigns_items" CASCADE;
  DROP TABLE "pages_blocks_campaigns" CASCADE;
  DROP TABLE "_pages_v_blocks_campaigns_items_included" CASCADE;
  DROP TABLE "_pages_v_blocks_campaigns_items" CASCADE;
  DROP TABLE "_pages_v_blocks_campaigns" CASCADE;
  ALTER TABLE "templates_slots" ALTER COLUMN "component" SET DATA TYPE text;
  DROP TYPE "public"."enum_templates_slots_component";
  CREATE TYPE "public"."enum_templates_slots_component" AS ENUM('hero', 'rich-text', 'stats', 'logos', 'features', 'page-cards', 'cta', 'tour-facts', 'list', 'itinerary', 'includes', 'gallery', 'faq', 'image', 'contact', 'testimonials', 'pricing', 'map', 'video', 'table', 'data-list', 'team');
  ALTER TABLE "templates_slots" ALTER COLUMN "component" SET DATA TYPE "public"."enum_templates_slots_component" USING "component"::"public"."enum_templates_slots_component";`)
}
