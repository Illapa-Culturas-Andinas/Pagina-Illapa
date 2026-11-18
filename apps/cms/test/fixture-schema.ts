import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

export async function installFixture(payload: Payload): Promise<void> {
  if (new URL(process.env.DATABASE_URL || '').pathname !== '/illapa_editorial_test') throw new Error('Dedicated test DB required')
  const db = payload.db.drizzle
  await db.execute(sql`
   CREATE TYPE "public"."enum_editorial_fixture_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__editorial_fixture_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__editorial_fixture_v_published_locale" AS ENUM('en', 'es', 'pt');
  CREATE TABLE "editorial_fixture" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_id" integer,
    "title" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_editorial_fixture_status" DEFAULT 'draft'
  );

  CREATE TABLE "_editorial_fixture_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_site_id" integer,
    "version_title" varchar,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__editorial_fixture_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "snapshot" boolean,
    "published_locale" "enum__editorial_fixture_v_published_locale",
    "latest" boolean
  );

  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "editorial_fixture_id" integer;
  ALTER TABLE "editorial_fixture" ADD CONSTRAINT "editorial_fixture_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_editorial_fixture_v" ADD CONSTRAINT "_editorial_fixture_v_parent_id_editorial_fixture_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."editorial_fixture"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_editorial_fixture_v" ADD CONSTRAINT "_editorial_fixture_v_version_site_id_sites_id_fk" FOREIGN KEY ("version_site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "editorial_fixture_site_idx" ON "editorial_fixture" USING btree ("site_id");
  CREATE INDEX "editorial_fixture_updated_at_idx" ON "editorial_fixture" USING btree ("updated_at");
  CREATE INDEX "editorial_fixture_created_at_idx" ON "editorial_fixture" USING btree ("created_at");
  CREATE INDEX "editorial_fixture__status_idx" ON "editorial_fixture" USING btree ("_status");
  CREATE INDEX "_editorial_fixture_v_parent_idx" ON "_editorial_fixture_v" USING btree ("parent_id");
  CREATE INDEX "_editorial_fixture_v_version_version_site_idx" ON "_editorial_fixture_v" USING btree ("version_site_id");
  CREATE INDEX "_editorial_fixture_v_version_version_updated_at_idx" ON "_editorial_fixture_v" USING btree ("version_updated_at");
  CREATE INDEX "_editorial_fixture_v_version_version_created_at_idx" ON "_editorial_fixture_v" USING btree ("version_created_at");
  CREATE INDEX "_editorial_fixture_v_version_version__status_idx" ON "_editorial_fixture_v" USING btree ("version__status");
  CREATE INDEX "_editorial_fixture_v_created_at_idx" ON "_editorial_fixture_v" USING btree ("created_at");
  CREATE INDEX "_editorial_fixture_v_updated_at_idx" ON "_editorial_fixture_v" USING btree ("updated_at");
  CREATE INDEX "_editorial_fixture_v_snapshot_idx" ON "_editorial_fixture_v" USING btree ("snapshot");
  CREATE INDEX "_editorial_fixture_v_published_locale_idx" ON "_editorial_fixture_v" USING btree ("published_locale");
  CREATE INDEX "_editorial_fixture_v_latest_idx" ON "_editorial_fixture_v" USING btree ("latest");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_editorial_fixture_fk" FOREIGN KEY ("editorial_fixture_id") REFERENCES "public"."editorial_fixture"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_editorial_fixture_id_idx" ON "payload_locked_documents_rels" USING btree ("editorial_fixture_id");`)
}
