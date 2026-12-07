import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

export async function installFixture(payload: Payload): Promise<void> {
  if (new URL(process.env.DATABASE_URL || '').pathname !== '/illapa_editorial_test') throw new Error('Dedicated test DB required')
  const db = payload.db.drizzle
  await db.execute(sql`
   CREATE TYPE "public"."enum_travel_resources_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__travel_resources_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__travel_resources_v_published_locale" AS ENUM('en', 'es', 'pt');
  CREATE TABLE "travel_resources" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_id" integer,
    "title" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_travel_resources_status" DEFAULT 'draft'
  );

  CREATE TABLE "_travel_resources_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_site_id" integer,
    "version_title" varchar,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__travel_resources_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "snapshot" boolean,
    "published_locale" "enum__travel_resources_v_published_locale",
    "latest" boolean
  );

  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "travel_resources_id" integer;
  ALTER TABLE "travel_resources" ADD CONSTRAINT "travel_resources_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_travel_resources_v" ADD CONSTRAINT "_travel_resources_v_parent_id_travel_resources_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."travel_resources"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_travel_resources_v" ADD CONSTRAINT "_travel_resources_v_version_site_id_sites_id_fk" FOREIGN KEY ("version_site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "travel_resources_site_idx" ON "travel_resources" USING btree ("site_id");
  CREATE INDEX "travel_resources_updated_at_idx" ON "travel_resources" USING btree ("updated_at");
  CREATE INDEX "travel_resources_created_at_idx" ON "travel_resources" USING btree ("created_at");
  CREATE INDEX "travel_resources__status_idx" ON "travel_resources" USING btree ("_status");
  CREATE INDEX "_travel_resources_v_parent_idx" ON "_travel_resources_v" USING btree ("parent_id");
  CREATE INDEX "_travel_resources_v_version_version_site_idx" ON "_travel_resources_v" USING btree ("version_site_id");
  CREATE INDEX "_travel_resources_v_version_version_updated_at_idx" ON "_travel_resources_v" USING btree ("version_updated_at");
  CREATE INDEX "_travel_resources_v_version_version_created_at_idx" ON "_travel_resources_v" USING btree ("version_created_at");
  CREATE INDEX "_travel_resources_v_version_version__status_idx" ON "_travel_resources_v" USING btree ("version__status");
  CREATE INDEX "_travel_resources_v_created_at_idx" ON "_travel_resources_v" USING btree ("created_at");
  CREATE INDEX "_travel_resources_v_updated_at_idx" ON "_travel_resources_v" USING btree ("updated_at");
  CREATE INDEX "_travel_resources_v_snapshot_idx" ON "_travel_resources_v" USING btree ("snapshot");
  CREATE INDEX "_travel_resources_v_published_locale_idx" ON "_travel_resources_v" USING btree ("published_locale");
  CREATE INDEX "_travel_resources_v_latest_idx" ON "_travel_resources_v" USING btree ("latest");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_travel_resources_fk" FOREIGN KEY ("travel_resources_id") REFERENCES "public"."travel_resources"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_travel_resources_id_idx" ON "payload_locked_documents_rels" USING btree ("travel_resources_id");
  ALTER TABLE "travel_resources" ADD COLUMN "category_id" integer REFERENCES "categories"("id") ON DELETE SET NULL;
  ALTER TABLE "travel_resources" ADD COLUMN "tag_id" integer REFERENCES "tags"("id") ON DELETE SET NULL;
  CREATE TABLE "travel_resources_blocks_prose" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "heading" varchar,
    "body" jsonb,
    "block_name" varchar
  );
  ALTER TABLE "travel_resources_blocks_prose" ADD CONSTRAINT "travel_resources_blocks_prose_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."travel_resources"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "travel_resources_blocks_prose_order_idx" ON "travel_resources_blocks_prose" USING btree ("_order");
  CREATE INDEX "travel_resources_blocks_prose_parent_id_idx" ON "travel_resources_blocks_prose" USING btree ("_parent_id");
  CREATE INDEX "travel_resources_blocks_prose_path_idx" ON "travel_resources_blocks_prose" USING btree ("_path");
  ALTER TABLE "_travel_resources_v" ADD COLUMN "version_category_id" integer REFERENCES "categories"("id") ON DELETE SET NULL;
  ALTER TABLE "_travel_resources_v" ADD COLUMN "version_tag_id" integer REFERENCES "tags"("id") ON DELETE SET NULL;
  CREATE TABLE "_travel_resources_v_blocks_prose" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "heading" varchar,
    "body" jsonb,
    "_uuid" varchar,
    "block_name" varchar
  );
  ALTER TABLE "_travel_resources_v_blocks_prose" ADD CONSTRAINT "_travel_resources_v_blocks_prose_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_travel_resources_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "_travel_resources_v_blocks_prose_order_idx" ON "_travel_resources_v_blocks_prose" USING btree ("_order");
  CREATE INDEX "_travel_resources_v_blocks_prose_parent_id_idx" ON "_travel_resources_v_blocks_prose" USING btree ("_parent_id");
  CREATE INDEX "_travel_resources_v_blocks_prose_path_idx" ON "_travel_resources_v_blocks_prose" USING btree ("_path");
  CREATE TABLE "travel_resources_blocks_governed_image" (
    "_order" integer NOT NULL, "_parent_id" integer NOT NULL, "_path" text NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL, "heading" varchar, "image_id" integer,
    "source" enum_component_image_source, "external_url" varchar,
    "alt" varchar, "license" varchar, "credit" varchar,
    "block_name" varchar,
    CONSTRAINT "travel_resources_governed_image_parent_fk" FOREIGN KEY ("_parent_id") REFERENCES "travel_resources"("id") ON DELETE cascade,
    CONSTRAINT "travel_resources_governed_image_media_fk" FOREIGN KEY ("image_id") REFERENCES "media"("id")
  );
  CREATE INDEX "travel_resources_governed_image_parent_idx" ON "travel_resources_blocks_governed_image"("_parent_id");
  CREATE INDEX "travel_resources_governed_image_media_idx" ON "travel_resources_blocks_governed_image"("image_id");
  CREATE TABLE "_travel_resources_v_blocks_governed_image" (
    "_order" integer NOT NULL, "_parent_id" integer NOT NULL, "_path" text NOT NULL,
    "id" serial PRIMARY KEY NOT NULL, "heading" varchar, "image_id" integer,
    "source" enum_component_image_source, "external_url" varchar,
    "alt" varchar, "license" varchar, "credit" varchar,
    "_uuid" varchar, "block_name" varchar,
    CONSTRAINT "travel_resources_v_governed_image_parent_fk" FOREIGN KEY ("_parent_id") REFERENCES "_travel_resources_v"("id") ON DELETE cascade,
    CONSTRAINT "travel_resources_v_governed_image_media_fk" FOREIGN KEY ("image_id") REFERENCES "media"("id")
  );
  CREATE INDEX "travel_resources_v_governed_image_parent_idx" ON "_travel_resources_v_blocks_governed_image"("_parent_id");
  CREATE INDEX "travel_resources_v_governed_image_media_idx" ON "_travel_resources_v_blocks_governed_image"("image_id");
`)
}
