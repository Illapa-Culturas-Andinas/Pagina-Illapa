import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

/** TER-13 public contract: one hero usage, Page hero/cta/gallery blocks, site logo
 * and one submenu level. Additive on upgrade; approved snapshot digests are kept.
 */

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_tours_media_references_usage" ADD VALUE 'hero';
  ALTER TYPE "public"."enum__tours_v_version_media_references_usage" ADD VALUE 'hero';
  ALTER TYPE "public"."enum_destinations_media_references_usage" ADD VALUE 'hero';
  ALTER TYPE "public"."enum__destinations_v_version_media_references_usage" ADD VALUE 'hero';
  ALTER TYPE "public"."enum_experiences_media_references_usage" ADD VALUE 'hero';
  ALTER TYPE "public"."enum__experiences_v_version_media_references_usage" ADD VALUE 'hero';
  ALTER TYPE "public"."enum_articles_media_references_usage" ADD VALUE 'hero';
  ALTER TYPE "public"."enum__articles_v_version_media_references_usage" ADD VALUE 'hero';
  ALTER TYPE "public"."enum_pages_media_references_usage" ADD VALUE 'hero';
  ALTER TYPE "public"."enum__pages_v_version_media_references_usage" ADD VALUE 'hero';
  CREATE TABLE "pages_blocks_hero" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "heading" varchar,
    "text" varchar,
    "image_id" integer,
    "block_name" varchar
  );

  CREATE TABLE "pages_blocks_cta" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "heading" varchar,
    "text" varchar,
    "label" varchar,
    "block_name" varchar
  );

  CREATE TABLE "pages_blocks_gallery_items" (
    "_order" integer NOT NULL,
    "_parent_id" varchar NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "image_id" integer,
    "caption" varchar
  );

  CREATE TABLE "pages_blocks_gallery" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "heading" varchar,
    "block_name" varchar
  );

  CREATE TABLE "_pages_v_blocks_hero" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "heading" varchar,
    "text" varchar,
    "image_id" integer,
    "_uuid" varchar,
    "block_name" varchar
  );

  CREATE TABLE "_pages_v_blocks_cta" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "heading" varchar,
    "text" varchar,
    "label" varchar,
    "_uuid" varchar,
    "block_name" varchar
  );

  CREATE TABLE "_pages_v_blocks_gallery_items" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "image_id" integer,
    "caption" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_pages_v_blocks_gallery" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "heading" varchar,
    "_uuid" varchar,
    "block_name" varchar
  );

  CREATE TABLE "settings_main_sub" (
    "_order" integer NOT NULL,
    "_parent_id" varchar NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label" varchar
  );

  CREATE TABLE "settings_footer_sub" (
    "_order" integer NOT NULL,
    "_parent_id" varchar NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label" varchar
  );

  CREATE TABLE "_settings_main_sub_v" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "label" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_settings_footer_sub_v" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "label" varchar,
    "_uuid" varchar
  );

  ALTER TABLE "site_settings" ADD COLUMN "logo_id" integer;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_logo_id" integer;
  ALTER TABLE "pages_blocks_hero" ADD CONSTRAINT "pages_blocks_hero_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_hero" ADD CONSTRAINT "pages_blocks_hero_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_blocks_cta" ADD CONSTRAINT "pages_blocks_cta_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_blocks_gallery_items" ADD CONSTRAINT "pages_blocks_gallery_items_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_blocks_gallery_items" ADD CONSTRAINT "pages_blocks_gallery_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages_blocks_gallery"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_blocks_gallery" ADD CONSTRAINT "pages_blocks_gallery_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_hero" ADD CONSTRAINT "_pages_v_blocks_hero_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_hero" ADD CONSTRAINT "_pages_v_blocks_hero_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_cta" ADD CONSTRAINT "_pages_v_blocks_cta_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_gallery_items" ADD CONSTRAINT "_pages_v_blocks_gallery_items_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_gallery_items" ADD CONSTRAINT "_pages_v_blocks_gallery_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v_blocks_gallery"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_gallery" ADD CONSTRAINT "_pages_v_blocks_gallery_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "settings_main_sub" ADD CONSTRAINT "settings_main_sub_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings_main_navigation"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "settings_footer_sub" ADD CONSTRAINT "settings_footer_sub_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings_footer_navigation"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_settings_main_sub_v" ADD CONSTRAINT "_settings_main_sub_v_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v_version_main_navigation"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_settings_footer_sub_v" ADD CONSTRAINT "_settings_footer_sub_v_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v_version_footer_navigation"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "pages_blocks_hero_order_idx" ON "pages_blocks_hero" USING btree ("_order");
  CREATE INDEX "pages_blocks_hero_parent_id_idx" ON "pages_blocks_hero" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_hero_path_idx" ON "pages_blocks_hero" USING btree ("_path");
  CREATE INDEX "pages_blocks_hero_image_idx" ON "pages_blocks_hero" USING btree ("image_id");
  CREATE INDEX "pages_blocks_cta_order_idx" ON "pages_blocks_cta" USING btree ("_order");
  CREATE INDEX "pages_blocks_cta_parent_id_idx" ON "pages_blocks_cta" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_cta_path_idx" ON "pages_blocks_cta" USING btree ("_path");
  CREATE INDEX "pages_blocks_gallery_items_order_idx" ON "pages_blocks_gallery_items" USING btree ("_order");
  CREATE INDEX "pages_blocks_gallery_items_parent_id_idx" ON "pages_blocks_gallery_items" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_gallery_items_image_idx" ON "pages_blocks_gallery_items" USING btree ("image_id");
  CREATE INDEX "pages_blocks_gallery_order_idx" ON "pages_blocks_gallery" USING btree ("_order");
  CREATE INDEX "pages_blocks_gallery_parent_id_idx" ON "pages_blocks_gallery" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_gallery_path_idx" ON "pages_blocks_gallery" USING btree ("_path");
  CREATE INDEX "_pages_v_blocks_hero_order_idx" ON "_pages_v_blocks_hero" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_hero_parent_id_idx" ON "_pages_v_blocks_hero" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_hero_path_idx" ON "_pages_v_blocks_hero" USING btree ("_path");
  CREATE INDEX "_pages_v_blocks_hero_image_idx" ON "_pages_v_blocks_hero" USING btree ("image_id");
  CREATE INDEX "_pages_v_blocks_cta_order_idx" ON "_pages_v_blocks_cta" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_cta_parent_id_idx" ON "_pages_v_blocks_cta" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_cta_path_idx" ON "_pages_v_blocks_cta" USING btree ("_path");
  CREATE INDEX "_pages_v_blocks_gallery_items_order_idx" ON "_pages_v_blocks_gallery_items" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_gallery_items_parent_id_idx" ON "_pages_v_blocks_gallery_items" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_gallery_items_image_idx" ON "_pages_v_blocks_gallery_items" USING btree ("image_id");
  CREATE INDEX "_pages_v_blocks_gallery_order_idx" ON "_pages_v_blocks_gallery" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_gallery_parent_id_idx" ON "_pages_v_blocks_gallery" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_gallery_path_idx" ON "_pages_v_blocks_gallery" USING btree ("_path");
  CREATE INDEX "settings_main_sub_order_idx" ON "settings_main_sub" USING btree ("_order");
  CREATE INDEX "settings_main_sub_parent_id_idx" ON "settings_main_sub" USING btree ("_parent_id");
  CREATE INDEX "settings_footer_sub_order_idx" ON "settings_footer_sub" USING btree ("_order");
  CREATE INDEX "settings_footer_sub_parent_id_idx" ON "settings_footer_sub" USING btree ("_parent_id");
  CREATE INDEX "_settings_main_sub_v_order_idx" ON "_settings_main_sub_v" USING btree ("_order");
  CREATE INDEX "_settings_main_sub_v_parent_id_idx" ON "_settings_main_sub_v" USING btree ("_parent_id");
  CREATE INDEX "_settings_footer_sub_v_order_idx" ON "_settings_footer_sub_v" USING btree ("_order");
  CREATE INDEX "_settings_footer_sub_v_parent_id_idx" ON "_settings_footer_sub_v" USING btree ("_parent_id");
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_logo_id_media_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_site_settings_v" ADD CONSTRAINT "_site_settings_v_version_logo_id_media_id_fk" FOREIGN KEY ("version_logo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "site_settings_logo_idx" ON "site_settings" USING btree ("logo_id");
  CREATE INDEX "_site_settings_v_version_version_logo_idx" ON "_site_settings_v" USING btree ("version_logo_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  // Destructive by definition: attested disposable databases only.
  for (const collection of ['tours', 'destinations', 'experiences', 'articles', 'pages']) {
    for (const table of [`${collection}_media_references`, `_${collection}_v_version_media_references`]) {
      await db.execute(sql`UPDATE ${sql.identifier(table)} SET usage='gallery' WHERE usage='hero'`)
    }
  }
  await db.execute(sql`
   ALTER TABLE "pages_blocks_hero" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_blocks_cta" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_blocks_gallery_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_blocks_gallery" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_blocks_hero" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_blocks_cta" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_blocks_gallery_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_blocks_gallery" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "settings_main_sub" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "settings_footer_sub" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_settings_main_sub_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_settings_footer_sub_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "pages_blocks_hero" CASCADE;
  DROP TABLE "pages_blocks_cta" CASCADE;
  DROP TABLE "pages_blocks_gallery_items" CASCADE;
  DROP TABLE "pages_blocks_gallery" CASCADE;
  DROP TABLE "_pages_v_blocks_hero" CASCADE;
  DROP TABLE "_pages_v_blocks_cta" CASCADE;
  DROP TABLE "_pages_v_blocks_gallery_items" CASCADE;
  DROP TABLE "_pages_v_blocks_gallery" CASCADE;
  DROP TABLE "settings_main_sub" CASCADE;
  DROP TABLE "settings_footer_sub" CASCADE;
  DROP TABLE "_settings_main_sub_v" CASCADE;
  DROP TABLE "_settings_footer_sub_v" CASCADE;
  ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_logo_id_media_id_fk";

  ALTER TABLE "_site_settings_v" DROP CONSTRAINT "_site_settings_v_version_logo_id_media_id_fk";

  ALTER TABLE "tours_media_references" ALTER COLUMN "usage" SET DATA TYPE text;
  DROP TYPE "public"."enum_tours_media_references_usage";
  CREATE TYPE "public"."enum_tours_media_references_usage" AS ENUM('gallery', 'social', 'document');
  ALTER TABLE "tours_media_references" ALTER COLUMN "usage" SET DATA TYPE "public"."enum_tours_media_references_usage" USING "usage"::"public"."enum_tours_media_references_usage";
  ALTER TABLE "_tours_v_version_media_references" ALTER COLUMN "usage" SET DATA TYPE text;
  DROP TYPE "public"."enum__tours_v_version_media_references_usage";
  CREATE TYPE "public"."enum__tours_v_version_media_references_usage" AS ENUM('gallery', 'social', 'document');
  ALTER TABLE "_tours_v_version_media_references" ALTER COLUMN "usage" SET DATA TYPE "public"."enum__tours_v_version_media_references_usage" USING "usage"::"public"."enum__tours_v_version_media_references_usage";
  ALTER TABLE "destinations_media_references" ALTER COLUMN "usage" SET DATA TYPE text;
  DROP TYPE "public"."enum_destinations_media_references_usage";
  CREATE TYPE "public"."enum_destinations_media_references_usage" AS ENUM('gallery', 'social', 'document');
  ALTER TABLE "destinations_media_references" ALTER COLUMN "usage" SET DATA TYPE "public"."enum_destinations_media_references_usage" USING "usage"::"public"."enum_destinations_media_references_usage";
  ALTER TABLE "_destinations_v_version_media_references" ALTER COLUMN "usage" SET DATA TYPE text;
  DROP TYPE "public"."enum__destinations_v_version_media_references_usage";
  CREATE TYPE "public"."enum__destinations_v_version_media_references_usage" AS ENUM('gallery', 'social', 'document');
  ALTER TABLE "_destinations_v_version_media_references" ALTER COLUMN "usage" SET DATA TYPE "public"."enum__destinations_v_version_media_references_usage" USING "usage"::"public"."enum__destinations_v_version_media_references_usage";
  ALTER TABLE "experiences_media_references" ALTER COLUMN "usage" SET DATA TYPE text;
  DROP TYPE "public"."enum_experiences_media_references_usage";
  CREATE TYPE "public"."enum_experiences_media_references_usage" AS ENUM('gallery', 'social', 'document');
  ALTER TABLE "experiences_media_references" ALTER COLUMN "usage" SET DATA TYPE "public"."enum_experiences_media_references_usage" USING "usage"::"public"."enum_experiences_media_references_usage";
  ALTER TABLE "_experiences_v_version_media_references" ALTER COLUMN "usage" SET DATA TYPE text;
  DROP TYPE "public"."enum__experiences_v_version_media_references_usage";
  CREATE TYPE "public"."enum__experiences_v_version_media_references_usage" AS ENUM('gallery', 'social', 'document');
  ALTER TABLE "_experiences_v_version_media_references" ALTER COLUMN "usage" SET DATA TYPE "public"."enum__experiences_v_version_media_references_usage" USING "usage"::"public"."enum__experiences_v_version_media_references_usage";
  ALTER TABLE "articles_media_references" ALTER COLUMN "usage" SET DATA TYPE text;
  DROP TYPE "public"."enum_articles_media_references_usage";
  CREATE TYPE "public"."enum_articles_media_references_usage" AS ENUM('gallery', 'social', 'document');
  ALTER TABLE "articles_media_references" ALTER COLUMN "usage" SET DATA TYPE "public"."enum_articles_media_references_usage" USING "usage"::"public"."enum_articles_media_references_usage";
  ALTER TABLE "_articles_v_version_media_references" ALTER COLUMN "usage" SET DATA TYPE text;
  DROP TYPE "public"."enum__articles_v_version_media_references_usage";
  CREATE TYPE "public"."enum__articles_v_version_media_references_usage" AS ENUM('gallery', 'social', 'document');
  ALTER TABLE "_articles_v_version_media_references" ALTER COLUMN "usage" SET DATA TYPE "public"."enum__articles_v_version_media_references_usage" USING "usage"::"public"."enum__articles_v_version_media_references_usage";
  ALTER TABLE "pages_media_references" ALTER COLUMN "usage" SET DATA TYPE text;
  DROP TYPE "public"."enum_pages_media_references_usage";
  CREATE TYPE "public"."enum_pages_media_references_usage" AS ENUM('gallery', 'social', 'document');
  ALTER TABLE "pages_media_references" ALTER COLUMN "usage" SET DATA TYPE "public"."enum_pages_media_references_usage" USING "usage"::"public"."enum_pages_media_references_usage";
  ALTER TABLE "_pages_v_version_media_references" ALTER COLUMN "usage" SET DATA TYPE text;
  DROP TYPE "public"."enum__pages_v_version_media_references_usage";
  CREATE TYPE "public"."enum__pages_v_version_media_references_usage" AS ENUM('gallery', 'social', 'document');
  ALTER TABLE "_pages_v_version_media_references" ALTER COLUMN "usage" SET DATA TYPE "public"."enum__pages_v_version_media_references_usage" USING "usage"::"public"."enum__pages_v_version_media_references_usage";
  DROP INDEX "site_settings_logo_idx";
  DROP INDEX "_site_settings_v_version_version_logo_idx";
  ALTER TABLE "site_settings" DROP COLUMN "logo_id";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_logo_id";`)
}
