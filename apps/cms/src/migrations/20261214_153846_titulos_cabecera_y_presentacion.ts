import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_pages_blocks_stats_items_icon" AS ENUM('travelers', 'route', 'shield', 'calendar', 'hiker', 'bus', 'bed', 'meals', 'ticket', 'guide', 'mountain', 'star', 'clock', 'pin', 'leaf', 'heart');
  CREATE TYPE "public"."enum_pages_blocks_features_style" AS ENUM('overlay', 'cards');
  CREATE TYPE "public"."enum_pages_blocks_page_cards_layout" AS ENUM('grid', 'carousel');
  CREATE TYPE "public"."enum__pages_v_blocks_stats_items_icon" AS ENUM('travelers', 'route', 'shield', 'calendar', 'hiker', 'bus', 'bed', 'meals', 'ticket', 'guide', 'mountain', 'star', 'clock', 'pin', 'leaf', 'heart');
  CREATE TYPE "public"."enum__pages_v_blocks_features_style" AS ENUM('overlay', 'cards');
  CREATE TYPE "public"."enum__pages_v_blocks_page_cards_layout" AS ENUM('grid', 'carousel');
  CREATE TABLE "sites_secondary_menu" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar NOT NULL
  );
  
  ALTER TABLE "pages_blocks_rich_text" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_stats_items" ADD COLUMN "icon" "enum_pages_blocks_stats_items_icon";
  ALTER TABLE "pages_blocks_stats" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_logos" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_features" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_features" ADD COLUMN "style" "enum_pages_blocks_features_style" DEFAULT 'overlay';
  ALTER TABLE "pages_blocks_page_cards" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_page_cards" ADD COLUMN "layout" "enum_pages_blocks_page_cards_layout" DEFAULT 'grid';
  ALTER TABLE "pages_blocks_page_cards" ADD COLUMN "badge" varchar;
  ALTER TABLE "pages_blocks_list" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_itinerary_days" ADD COLUMN "summary" varchar;
  ALTER TABLE "pages_blocks_itinerary" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_includes" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_includes" ADD COLUMN "text" varchar;
  ALTER TABLE "pages_blocks_gallery" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_faq" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_contact" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_testimonials" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_testimonials" ADD COLUMN "text" varchar;
  ALTER TABLE "pages_blocks_pricing" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_map" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_video" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_table" ADD COLUMN "kicker" varchar;
  ALTER TABLE "pages_blocks_data_list" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_rich_text" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_stats_items" ADD COLUMN "icon" "enum__pages_v_blocks_stats_items_icon";
  ALTER TABLE "_pages_v_blocks_stats" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_logos" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_features" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_features" ADD COLUMN "style" "enum__pages_v_blocks_features_style" DEFAULT 'overlay';
  ALTER TABLE "_pages_v_blocks_page_cards" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_page_cards" ADD COLUMN "layout" "enum__pages_v_blocks_page_cards_layout" DEFAULT 'grid';
  ALTER TABLE "_pages_v_blocks_page_cards" ADD COLUMN "badge" varchar;
  ALTER TABLE "_pages_v_blocks_list" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_itinerary_days" ADD COLUMN "summary" varchar;
  ALTER TABLE "_pages_v_blocks_itinerary" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_includes" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_includes" ADD COLUMN "text" varchar;
  ALTER TABLE "_pages_v_blocks_gallery" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_faq" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_contact" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_testimonials" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_testimonials" ADD COLUMN "text" varchar;
  ALTER TABLE "_pages_v_blocks_pricing" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_map" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_video" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_table" ADD COLUMN "kicker" varchar;
  ALTER TABLE "_pages_v_blocks_data_list" ADD COLUMN "kicker" varchar;
  ALTER TABLE "sites" ADD COLUMN "header_button_label" varchar;
  ALTER TABLE "sites" ADD COLUMN "header_button_url" varchar;
  ALTER TABLE "sites_secondary_menu" ADD CONSTRAINT "sites_secondary_menu_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "sites_secondary_menu_order_idx" ON "sites_secondary_menu" USING btree ("_order");
  CREATE INDEX "sites_secondary_menu_parent_id_idx" ON "sites_secondary_menu" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "sites_secondary_menu" CASCADE;
  ALTER TABLE "pages_blocks_rich_text" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_stats_items" DROP COLUMN "icon";
  ALTER TABLE "pages_blocks_stats" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_logos" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_features" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_features" DROP COLUMN "style";
  ALTER TABLE "pages_blocks_page_cards" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_page_cards" DROP COLUMN "layout";
  ALTER TABLE "pages_blocks_page_cards" DROP COLUMN "badge";
  ALTER TABLE "pages_blocks_list" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_itinerary_days" DROP COLUMN "summary";
  ALTER TABLE "pages_blocks_itinerary" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_includes" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_includes" DROP COLUMN "text";
  ALTER TABLE "pages_blocks_gallery" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_faq" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_contact" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_testimonials" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_testimonials" DROP COLUMN "text";
  ALTER TABLE "pages_blocks_pricing" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_map" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_video" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_table" DROP COLUMN "kicker";
  ALTER TABLE "pages_blocks_data_list" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_rich_text" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_stats_items" DROP COLUMN "icon";
  ALTER TABLE "_pages_v_blocks_stats" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_logos" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_features" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_features" DROP COLUMN "style";
  ALTER TABLE "_pages_v_blocks_page_cards" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_page_cards" DROP COLUMN "layout";
  ALTER TABLE "_pages_v_blocks_page_cards" DROP COLUMN "badge";
  ALTER TABLE "_pages_v_blocks_list" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_itinerary_days" DROP COLUMN "summary";
  ALTER TABLE "_pages_v_blocks_itinerary" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_includes" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_includes" DROP COLUMN "text";
  ALTER TABLE "_pages_v_blocks_gallery" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_faq" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_contact" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_testimonials" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_testimonials" DROP COLUMN "text";
  ALTER TABLE "_pages_v_blocks_pricing" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_map" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_video" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_table" DROP COLUMN "kicker";
  ALTER TABLE "_pages_v_blocks_data_list" DROP COLUMN "kicker";
  ALTER TABLE "sites" DROP COLUMN "header_button_label";
  ALTER TABLE "sites" DROP COLUMN "header_button_url";
  DROP TYPE "public"."enum_pages_blocks_stats_items_icon";
  DROP TYPE "public"."enum_pages_blocks_features_style";
  DROP TYPE "public"."enum_pages_blocks_page_cards_layout";
  DROP TYPE "public"."enum__pages_v_blocks_stats_items_icon";
  DROP TYPE "public"."enum__pages_v_blocks_features_style";
  DROP TYPE "public"."enum__pages_v_blocks_page_cards_layout";`)
}
