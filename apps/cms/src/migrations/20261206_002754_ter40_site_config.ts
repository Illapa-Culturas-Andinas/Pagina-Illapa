import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

// Keep Unit B's authorization for all other models. Settings drafts require
// their own capability; review and publication use the existing decision roles.
const editorialCapability = (ter40: boolean) => sql`
  CREATE OR REPLACE FUNCTION illapa_can_editorial(actor integer, site integer, collection text, action text) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $fn$
    SELECT ${ter40 ? sql`CASE WHEN collection = 'site-settings' AND action IN ('create','edit','submit','return')
      THEN illapa_has_site_capability(actor, site, 'settings.manage') ELSE` : sql``}
    illapa_has_site_capability(actor, site, CASE action
      WHEN 'read' THEN 'pages.read'
      WHEN 'create' THEN 'pages.create'
      WHEN 'edit' THEN 'pages.update'
      WHEN 'return' THEN 'pages.update'
      WHEN 'submit' THEN 'pages.submit'
      WHEN 'approve' THEN 'pages.approve'
      WHEN 'reject' THEN 'pages.review'
      WHEN 'publish' THEN 'pages.publish'
      WHEN 'publish-direct' THEN 'pages.publish.direct'
      WHEN 'archive' THEN 'pages.publish'
      WHEN 'withdraw' THEN 'pages.publish'
    END) OR action IN ('read', 'create', 'edit', 'submit', 'return', 'approve', 'reject', 'publish')
      AND illapa_has_site_capability(actor, site, CASE
        WHEN collection IN ('categories','tags') THEN 'categories.manage'
        ${ter40 ? sql`WHEN collection = 'site-settings' AND action = 'read' THEN 'settings.manage'` : sql`
          WHEN collection = 'site-settings' THEN 'settings.manage'`}
      END)${ter40 ? sql` END` : sql``}
  $fn$;
`

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TYPE "public"."enum_settings_social_network" AS ENUM('facebook', 'instagram', 'youtube', 'linkedin', 'tiktok', 'x');
  CREATE TYPE "public"."enum_settings_main_sub_link_kind" AS ENUM('page', 'category', 'external');
  CREATE TYPE "public"."enum_site_settings_main_navigation_link_kind" AS ENUM('page', 'category', 'external', 'group');
  CREATE TYPE "public"."enum_settings_footer_sub_link_kind" AS ENUM('page', 'category', 'external');
  CREATE TYPE "public"."enum_site_settings_footer_navigation_link_kind" AS ENUM('page', 'category', 'external', 'group');
  CREATE TYPE "public"."enum_settings_footer_links_link_kind" AS ENUM('page', 'category', 'external');
  CREATE TYPE "public"."enum_site_settings_brand_tone" AS ENUM('natural', 'neutral');
  CREATE TYPE "public"."enum_site_settings_header_mode" AS ENUM('brand', 'brand-and-tagline');
  CREATE TYPE "public"."enum__settings_social_v_network" AS ENUM('facebook', 'instagram', 'youtube', 'linkedin', 'tiktok', 'x');
  CREATE TYPE "public"."enum__settings_main_sub_v_link_kind" AS ENUM('page', 'category', 'external');
  CREATE TYPE "public"."enum__site_settings_v_version_main_navigation_link_kind" AS ENUM('page', 'category', 'external', 'group');
  CREATE TYPE "public"."enum__settings_footer_sub_v_link_kind" AS ENUM('page', 'category', 'external');
  CREATE TYPE "public"."enum__site_settings_v_version_footer_navigation_link_kind" AS ENUM('page', 'category', 'external', 'group');
  CREATE TYPE "public"."enum__settings_footer_links_v_link_kind" AS ENUM('page', 'category', 'external');
  CREATE TYPE "public"."enum__site_settings_v_version_brand_tone" AS ENUM('natural', 'neutral');
  CREATE TYPE "public"."enum__site_settings_v_version_header_mode" AS ENUM('brand', 'brand-and-tagline');
  CREATE TABLE "settings_social" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "network" "enum_settings_social_network",
    "external_url" varchar
  );
  CREATE TABLE "settings_footer_links" (
    "_order" integer NOT NULL,
    "_parent_id" varchar NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label" varchar,
    "link_kind" "enum_settings_footer_links_link_kind",
    "external_url" varchar,
    "hidden" boolean
  );
  CREATE TABLE "settings_footer_cols" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "heading" varchar
  );
  CREATE TABLE "_settings_social_v" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "network" "enum__settings_social_v_network",
    "external_url" varchar,
    "_uuid" varchar
  );
  CREATE TABLE "_settings_footer_links_v" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "label" varchar,
    "link_kind" "enum__settings_footer_links_v_link_kind",
    "external_url" varchar,
    "hidden" boolean,
    "_uuid" varchar
  );
  CREATE TABLE "_settings_footer_cols_v" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "heading" varchar,
    "_uuid" varchar
  );
  ALTER TABLE "settings_main_sub" ADD COLUMN "link_kind" "enum_settings_main_sub_link_kind";
  ALTER TABLE "settings_main_sub" ADD COLUMN "external_url" varchar;
  ALTER TABLE "settings_main_sub" ADD COLUMN "hidden" boolean;
  ALTER TABLE "site_settings_main_navigation" ADD COLUMN "link_kind" "enum_site_settings_main_navigation_link_kind";
  ALTER TABLE "site_settings_main_navigation" ADD COLUMN "external_url" varchar;
  ALTER TABLE "site_settings_main_navigation" ADD COLUMN "hidden" boolean;
  ALTER TABLE "settings_footer_sub" ADD COLUMN "link_kind" "enum_settings_footer_sub_link_kind";
  ALTER TABLE "settings_footer_sub" ADD COLUMN "external_url" varchar;
  ALTER TABLE "settings_footer_sub" ADD COLUMN "hidden" boolean;
  ALTER TABLE "site_settings_footer_navigation" ADD COLUMN "link_kind" "enum_site_settings_footer_navigation_link_kind";
  ALTER TABLE "site_settings_footer_navigation" ADD COLUMN "external_url" varchar;
  ALTER TABLE "site_settings_footer_navigation" ADD COLUMN "hidden" boolean;
  ALTER TABLE "site_settings" ADD COLUMN "favicon_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "brand_tone" "enum_site_settings_brand_tone";
  ALTER TABLE "site_settings" ADD COLUMN "header_mode" "enum_site_settings_header_mode";
  ALTER TABLE "site_settings" ADD COLUMN "contact_whatsapp" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "contact_address" varchar;
  ALTER TABLE "site_settings_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "_settings_main_sub_v" ADD COLUMN "link_kind" "enum__settings_main_sub_v_link_kind";
  ALTER TABLE "_settings_main_sub_v" ADD COLUMN "external_url" varchar;
  ALTER TABLE "_settings_main_sub_v" ADD COLUMN "hidden" boolean;
  ALTER TABLE "_site_settings_v_version_main_navigation" ADD COLUMN "link_kind" "enum__site_settings_v_version_main_navigation_link_kind";
  ALTER TABLE "_site_settings_v_version_main_navigation" ADD COLUMN "external_url" varchar;
  ALTER TABLE "_site_settings_v_version_main_navigation" ADD COLUMN "hidden" boolean;
  ALTER TABLE "_settings_footer_sub_v" ADD COLUMN "link_kind" "enum__settings_footer_sub_v_link_kind";
  ALTER TABLE "_settings_footer_sub_v" ADD COLUMN "external_url" varchar;
  ALTER TABLE "_settings_footer_sub_v" ADD COLUMN "hidden" boolean;
  ALTER TABLE "_site_settings_v_version_footer_navigation" ADD COLUMN "link_kind" "enum__site_settings_v_version_footer_navigation_link_kind";
  ALTER TABLE "_site_settings_v_version_footer_navigation" ADD COLUMN "external_url" varchar;
  ALTER TABLE "_site_settings_v_version_footer_navigation" ADD COLUMN "hidden" boolean;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_favicon_id" integer;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_brand_tone" "enum__site_settings_v_version_brand_tone";
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_header_mode" "enum__site_settings_v_version_header_mode";
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_contact_whatsapp" varchar;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_contact_address" varchar;
  ALTER TABLE "_site_settings_v_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "settings_social" ADD CONSTRAINT "settings_social_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "settings_footer_links" ADD CONSTRAINT "settings_footer_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."settings_footer_cols"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "settings_footer_cols" ADD CONSTRAINT "settings_footer_cols_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_settings_social_v" ADD CONSTRAINT "_settings_social_v_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_settings_footer_links_v" ADD CONSTRAINT "_settings_footer_links_v_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_settings_footer_cols_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_settings_footer_cols_v" ADD CONSTRAINT "_settings_footer_cols_v_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "settings_social_order_idx" ON "settings_social" USING btree ("_order");
  CREATE INDEX "settings_social_parent_id_idx" ON "settings_social" USING btree ("_parent_id");
  CREATE INDEX "settings_footer_links_order_idx" ON "settings_footer_links" USING btree ("_order");
  CREATE INDEX "settings_footer_links_parent_id_idx" ON "settings_footer_links" USING btree ("_parent_id");
  CREATE INDEX "settings_footer_cols_order_idx" ON "settings_footer_cols" USING btree ("_order");
  CREATE INDEX "settings_footer_cols_parent_id_idx" ON "settings_footer_cols" USING btree ("_parent_id");
  CREATE INDEX "_settings_social_v_order_idx" ON "_settings_social_v" USING btree ("_order");
  CREATE INDEX "_settings_social_v_parent_id_idx" ON "_settings_social_v" USING btree ("_parent_id");
  CREATE INDEX "_settings_footer_links_v_order_idx" ON "_settings_footer_links_v" USING btree ("_order");
  CREATE INDEX "_settings_footer_links_v_parent_id_idx" ON "_settings_footer_links_v" USING btree ("_parent_id");
  CREATE INDEX "_settings_footer_cols_v_order_idx" ON "_settings_footer_cols_v" USING btree ("_order");
  CREATE INDEX "_settings_footer_cols_v_parent_id_idx" ON "_settings_footer_cols_v" USING btree ("_parent_id");
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_favicon_id_media_id_fk" FOREIGN KEY ("favicon_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings_rels" ADD CONSTRAINT "site_settings_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v" ADD CONSTRAINT "_site_settings_v_version_favicon_id_media_id_fk" FOREIGN KEY ("version_favicon_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_site_settings_v_rels" ADD CONSTRAINT "_site_settings_v_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "site_settings_favicon_idx" ON "site_settings" USING btree ("favicon_id");
  CREATE INDEX "site_settings_rels_categories_id_idx" ON "site_settings_rels" USING btree ("categories_id");
  CREATE INDEX "_site_settings_v_version_version_favicon_idx" ON "_site_settings_v" USING btree ("version_favicon_id");
  CREATE INDEX "_site_settings_v_rels_categories_id_idx" ON "_site_settings_v_rels" USING btree ("categories_id");
  `)
  await db.execute(editorialCapability(true))
  await db.execute(sql`SELECT illapa_apply_privileges()`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(editorialCapability(false))
  await db.execute(sql`
  DROP TABLE "settings_social" CASCADE;
  DROP TABLE "settings_footer_links" CASCADE;
  DROP TABLE "settings_footer_cols" CASCADE;
  DROP TABLE "_settings_social_v" CASCADE;
  DROP TABLE "_settings_footer_links_v" CASCADE;
  DROP TABLE "_settings_footer_cols_v" CASCADE;
  ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_favicon_id_media_id_fk";
  ALTER TABLE "site_settings_rels" DROP CONSTRAINT "site_settings_rels_categories_fk";
  ALTER TABLE "_site_settings_v" DROP CONSTRAINT "_site_settings_v_version_favicon_id_media_id_fk";
  ALTER TABLE "_site_settings_v_rels" DROP CONSTRAINT "_site_settings_v_rels_categories_fk";
  DROP INDEX "site_settings_favicon_idx";
  DROP INDEX "site_settings_rels_categories_id_idx";
  DROP INDEX "_site_settings_v_version_version_favicon_idx";
  DROP INDEX "_site_settings_v_rels_categories_id_idx";
  ALTER TABLE "settings_main_sub" DROP COLUMN "link_kind";
  ALTER TABLE "settings_main_sub" DROP COLUMN "external_url";
  ALTER TABLE "settings_main_sub" DROP COLUMN "hidden";
  ALTER TABLE "site_settings_main_navigation" DROP COLUMN "link_kind";
  ALTER TABLE "site_settings_main_navigation" DROP COLUMN "external_url";
  ALTER TABLE "site_settings_main_navigation" DROP COLUMN "hidden";
  ALTER TABLE "settings_footer_sub" DROP COLUMN "link_kind";
  ALTER TABLE "settings_footer_sub" DROP COLUMN "external_url";
  ALTER TABLE "settings_footer_sub" DROP COLUMN "hidden";
  ALTER TABLE "site_settings_footer_navigation" DROP COLUMN "link_kind";
  ALTER TABLE "site_settings_footer_navigation" DROP COLUMN "external_url";
  ALTER TABLE "site_settings_footer_navigation" DROP COLUMN "hidden";
  ALTER TABLE "site_settings" DROP COLUMN "favicon_id";
  ALTER TABLE "site_settings" DROP COLUMN "brand_tone";
  ALTER TABLE "site_settings" DROP COLUMN "header_mode";
  ALTER TABLE "site_settings" DROP COLUMN "contact_whatsapp";
  ALTER TABLE "site_settings" DROP COLUMN "contact_address";
  ALTER TABLE "site_settings_rels" DROP COLUMN "categories_id";
  ALTER TABLE "_settings_main_sub_v" DROP COLUMN "link_kind";
  ALTER TABLE "_settings_main_sub_v" DROP COLUMN "external_url";
  ALTER TABLE "_settings_main_sub_v" DROP COLUMN "hidden";
  ALTER TABLE "_site_settings_v_version_main_navigation" DROP COLUMN "link_kind";
  ALTER TABLE "_site_settings_v_version_main_navigation" DROP COLUMN "external_url";
  ALTER TABLE "_site_settings_v_version_main_navigation" DROP COLUMN "hidden";
  ALTER TABLE "_settings_footer_sub_v" DROP COLUMN "link_kind";
  ALTER TABLE "_settings_footer_sub_v" DROP COLUMN "external_url";
  ALTER TABLE "_settings_footer_sub_v" DROP COLUMN "hidden";
  ALTER TABLE "_site_settings_v_version_footer_navigation" DROP COLUMN "link_kind";
  ALTER TABLE "_site_settings_v_version_footer_navigation" DROP COLUMN "external_url";
  ALTER TABLE "_site_settings_v_version_footer_navigation" DROP COLUMN "hidden";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_favicon_id";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_brand_tone";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_header_mode";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_contact_whatsapp";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_contact_address";
  ALTER TABLE "_site_settings_v_rels" DROP COLUMN "categories_id";
  DROP TYPE "public"."enum_settings_social_network";
  DROP TYPE "public"."enum_settings_main_sub_link_kind";
  DROP TYPE "public"."enum_site_settings_main_navigation_link_kind";
  DROP TYPE "public"."enum_settings_footer_sub_link_kind";
  DROP TYPE "public"."enum_site_settings_footer_navigation_link_kind";
  DROP TYPE "public"."enum_settings_footer_links_link_kind";
  DROP TYPE "public"."enum_site_settings_brand_tone";
  DROP TYPE "public"."enum_site_settings_header_mode";
  DROP TYPE "public"."enum__settings_social_v_network";
  DROP TYPE "public"."enum__settings_main_sub_v_link_kind";
  DROP TYPE "public"."enum__site_settings_v_version_main_navigation_link_kind";
  DROP TYPE "public"."enum__settings_footer_sub_v_link_kind";
  DROP TYPE "public"."enum__site_settings_v_version_footer_navigation_link_kind";
  DROP TYPE "public"."enum__settings_footer_links_v_link_kind";
  DROP TYPE "public"."enum__site_settings_v_version_brand_tone";
  DROP TYPE "public"."enum__site_settings_v_version_header_mode";
  `)
}
