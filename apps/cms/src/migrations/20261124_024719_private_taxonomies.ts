import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

import { assertDisposableDown } from '../operations/disposableDatabase.ts'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_categories_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__categories_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__categories_v_published_locale" AS ENUM('en', 'es', 'pt');
  CREATE TYPE "public"."enum_tags_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__tags_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__tags_v_published_locale" AS ENUM('en', 'es', 'pt');
  CREATE TABLE "categories" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_id" integer,
    "title" varchar,
    "description" varchar,
    "parent_id" integer,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_categories_status" DEFAULT 'draft'
  );

  CREATE TABLE "_categories_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_site_id" integer,
    "version_title" varchar,
    "version_description" varchar,
    "version_parent_id" integer,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__categories_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "snapshot" boolean,
    "published_locale" "enum__categories_v_published_locale",
    "latest" boolean
  );

  CREATE TABLE "tags" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_id" integer,
    "title" varchar,
    "description" varchar,
    "parent_id" integer,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_tags_status" DEFAULT 'draft'
  );

  CREATE TABLE "_tags_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_site_id" integer,
    "version_title" varchar,
    "version_description" varchar,
    "version_parent_id" integer,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__tags_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "snapshot" boolean,
    "published_locale" "enum__tags_v_published_locale",
    "latest" boolean
  );

  ALTER TABLE "tours_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "tours_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "_tours_v_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "_tours_v_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "destinations_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "destinations_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "_destinations_v_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "_destinations_v_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "experiences_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "experiences_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "_experiences_v_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "_experiences_v_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "articles_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "articles_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "_articles_v_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "_articles_v_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "pages_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "pages_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "_pages_v_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "_pages_v_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "categories_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "categories" ADD CONSTRAINT "categories_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_categories_v" ADD CONSTRAINT "_categories_v_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_categories_v" ADD CONSTRAINT "_categories_v_version_site_id_sites_id_fk" FOREIGN KEY ("version_site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_categories_v" ADD CONSTRAINT "_categories_v_version_parent_id_categories_id_fk" FOREIGN KEY ("version_parent_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "tags" ADD CONSTRAINT "tags_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "tags" ADD CONSTRAINT "tags_parent_id_tags_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."tags"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_tags_v" ADD CONSTRAINT "_tags_v_parent_id_tags_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."tags"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_tags_v" ADD CONSTRAINT "_tags_v_version_site_id_sites_id_fk" FOREIGN KEY ("version_site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_tags_v" ADD CONSTRAINT "_tags_v_version_parent_id_tags_id_fk" FOREIGN KEY ("version_parent_id") REFERENCES "public"."tags"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "categories_site_idx" ON "categories" USING btree ("site_id");
  CREATE INDEX "categories_parent_idx" ON "categories" USING btree ("parent_id");
  CREATE INDEX "categories_updated_at_idx" ON "categories" USING btree ("updated_at");
  CREATE INDEX "categories_created_at_idx" ON "categories" USING btree ("created_at");
  CREATE INDEX "categories__status_idx" ON "categories" USING btree ("_status");
  CREATE INDEX "_categories_v_parent_idx" ON "_categories_v" USING btree ("parent_id");
  CREATE INDEX "_categories_v_version_version_site_idx" ON "_categories_v" USING btree ("version_site_id");
  CREATE INDEX "_categories_v_version_version_parent_idx" ON "_categories_v" USING btree ("version_parent_id");
  CREATE INDEX "_categories_v_version_version_updated_at_idx" ON "_categories_v" USING btree ("version_updated_at");
  CREATE INDEX "_categories_v_version_version_created_at_idx" ON "_categories_v" USING btree ("version_created_at");
  CREATE INDEX "_categories_v_version_version__status_idx" ON "_categories_v" USING btree ("version__status");
  CREATE INDEX "_categories_v_created_at_idx" ON "_categories_v" USING btree ("created_at");
  CREATE INDEX "_categories_v_updated_at_idx" ON "_categories_v" USING btree ("updated_at");
  CREATE INDEX "_categories_v_snapshot_idx" ON "_categories_v" USING btree ("snapshot");
  CREATE INDEX "_categories_v_published_locale_idx" ON "_categories_v" USING btree ("published_locale");
  CREATE INDEX "_categories_v_latest_idx" ON "_categories_v" USING btree ("latest");
  CREATE INDEX "tags_site_idx" ON "tags" USING btree ("site_id");
  CREATE INDEX "tags_parent_idx" ON "tags" USING btree ("parent_id");
  CREATE INDEX "tags_updated_at_idx" ON "tags" USING btree ("updated_at");
  CREATE INDEX "tags_created_at_idx" ON "tags" USING btree ("created_at");
  CREATE INDEX "tags__status_idx" ON "tags" USING btree ("_status");
  CREATE INDEX "_tags_v_parent_idx" ON "_tags_v" USING btree ("parent_id");
  CREATE INDEX "_tags_v_version_version_site_idx" ON "_tags_v" USING btree ("version_site_id");
  CREATE INDEX "_tags_v_version_version_parent_idx" ON "_tags_v" USING btree ("version_parent_id");
  CREATE INDEX "_tags_v_version_version_updated_at_idx" ON "_tags_v" USING btree ("version_updated_at");
  CREATE INDEX "_tags_v_version_version_created_at_idx" ON "_tags_v" USING btree ("version_created_at");
  CREATE INDEX "_tags_v_version_version__status_idx" ON "_tags_v" USING btree ("version__status");
  CREATE INDEX "_tags_v_created_at_idx" ON "_tags_v" USING btree ("created_at");
  CREATE INDEX "_tags_v_updated_at_idx" ON "_tags_v" USING btree ("updated_at");
  CREATE INDEX "_tags_v_snapshot_idx" ON "_tags_v" USING btree ("snapshot");
  CREATE INDEX "_tags_v_published_locale_idx" ON "_tags_v" USING btree ("published_locale");
  CREATE INDEX "_tags_v_latest_idx" ON "_tags_v" USING btree ("latest");
  ALTER TABLE "tours_rels" ADD CONSTRAINT "tours_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_rels" ADD CONSTRAINT "tours_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_rels" ADD CONSTRAINT "_tours_v_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_rels" ADD CONSTRAINT "_tours_v_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations_rels" ADD CONSTRAINT "destinations_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations_rels" ADD CONSTRAINT "destinations_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v_rels" ADD CONSTRAINT "_destinations_v_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v_rels" ADD CONSTRAINT "_destinations_v_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences_rels" ADD CONSTRAINT "experiences_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences_rels" ADD CONSTRAINT "experiences_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v_rels" ADD CONSTRAINT "_experiences_v_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v_rels" ADD CONSTRAINT "_experiences_v_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "tours_rels_categories_id_idx" ON "tours_rels" USING btree ("categories_id");
  CREATE INDEX "tours_rels_tags_id_idx" ON "tours_rels" USING btree ("tags_id");
  CREATE INDEX "_tours_v_rels_categories_id_idx" ON "_tours_v_rels" USING btree ("categories_id");
  CREATE INDEX "_tours_v_rels_tags_id_idx" ON "_tours_v_rels" USING btree ("tags_id");
  CREATE INDEX "destinations_rels_categories_id_idx" ON "destinations_rels" USING btree ("categories_id");
  CREATE INDEX "destinations_rels_tags_id_idx" ON "destinations_rels" USING btree ("tags_id");
  CREATE INDEX "_destinations_v_rels_categories_id_idx" ON "_destinations_v_rels" USING btree ("categories_id");
  CREATE INDEX "_destinations_v_rels_tags_id_idx" ON "_destinations_v_rels" USING btree ("tags_id");
  CREATE INDEX "experiences_rels_categories_id_idx" ON "experiences_rels" USING btree ("categories_id");
  CREATE INDEX "experiences_rels_tags_id_idx" ON "experiences_rels" USING btree ("tags_id");
  CREATE INDEX "_experiences_v_rels_categories_id_idx" ON "_experiences_v_rels" USING btree ("categories_id");
  CREATE INDEX "_experiences_v_rels_tags_id_idx" ON "_experiences_v_rels" USING btree ("tags_id");
  CREATE INDEX "articles_rels_categories_id_idx" ON "articles_rels" USING btree ("categories_id");
  CREATE INDEX "articles_rels_tags_id_idx" ON "articles_rels" USING btree ("tags_id");
  CREATE INDEX "_articles_v_rels_categories_id_idx" ON "_articles_v_rels" USING btree ("categories_id");
  CREATE INDEX "_articles_v_rels_tags_id_idx" ON "_articles_v_rels" USING btree ("tags_id");
  CREATE INDEX "pages_rels_categories_id_idx" ON "pages_rels" USING btree ("categories_id");
  CREATE INDEX "pages_rels_tags_id_idx" ON "pages_rels" USING btree ("tags_id");
  CREATE INDEX "_pages_v_rels_categories_id_idx" ON "_pages_v_rels" USING btree ("categories_id");
  CREATE INDEX "_pages_v_rels_tags_id_idx" ON "_pages_v_rels" USING btree ("tags_id");
  CREATE INDEX "payload_locked_documents_rels_categories_id_idx" ON "payload_locked_documents_rels" USING btree ("categories_id");
  CREATE INDEX "payload_locked_documents_rels_tags_id_idx" ON "payload_locked_documents_rels" USING btree ("tags_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
   ALTER TABLE "categories" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_categories_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tags" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_tags_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tours_rels" DROP CONSTRAINT "tours_rels_categories_fk";

  ALTER TABLE "tours_rels" DROP CONSTRAINT "tours_rels_tags_fk";

  ALTER TABLE "_tours_v_rels" DROP CONSTRAINT "_tours_v_rels_categories_fk";

  ALTER TABLE "_tours_v_rels" DROP CONSTRAINT "_tours_v_rels_tags_fk";

  ALTER TABLE "destinations_rels" DROP CONSTRAINT "destinations_rels_categories_fk";

  ALTER TABLE "destinations_rels" DROP CONSTRAINT "destinations_rels_tags_fk";

  ALTER TABLE "_destinations_v_rels" DROP CONSTRAINT "_destinations_v_rels_categories_fk";

  ALTER TABLE "_destinations_v_rels" DROP CONSTRAINT "_destinations_v_rels_tags_fk";

  ALTER TABLE "experiences_rels" DROP CONSTRAINT "experiences_rels_categories_fk";

  ALTER TABLE "experiences_rels" DROP CONSTRAINT "experiences_rels_tags_fk";

  ALTER TABLE "_experiences_v_rels" DROP CONSTRAINT "_experiences_v_rels_categories_fk";

  ALTER TABLE "_experiences_v_rels" DROP CONSTRAINT "_experiences_v_rels_tags_fk";

  ALTER TABLE "articles_rels" DROP CONSTRAINT "articles_rels_categories_fk";

  ALTER TABLE "articles_rels" DROP CONSTRAINT "articles_rels_tags_fk";

  ALTER TABLE "_articles_v_rels" DROP CONSTRAINT "_articles_v_rels_categories_fk";

  ALTER TABLE "_articles_v_rels" DROP CONSTRAINT "_articles_v_rels_tags_fk";

  ALTER TABLE "pages_rels" DROP CONSTRAINT "pages_rels_categories_fk";

  ALTER TABLE "pages_rels" DROP CONSTRAINT "pages_rels_tags_fk";

  ALTER TABLE "_pages_v_rels" DROP CONSTRAINT "_pages_v_rels_categories_fk";

  ALTER TABLE "_pages_v_rels" DROP CONSTRAINT "_pages_v_rels_tags_fk";

  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_categories_fk";

  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_tags_fk";

  DROP INDEX "tours_rels_categories_id_idx";
  DROP INDEX "tours_rels_tags_id_idx";
  DROP INDEX "_tours_v_rels_categories_id_idx";
  DROP INDEX "_tours_v_rels_tags_id_idx";
  DROP INDEX "destinations_rels_categories_id_idx";
  DROP INDEX "destinations_rels_tags_id_idx";
  DROP INDEX "_destinations_v_rels_categories_id_idx";
  DROP INDEX "_destinations_v_rels_tags_id_idx";
  DROP INDEX "experiences_rels_categories_id_idx";
  DROP INDEX "experiences_rels_tags_id_idx";
  DROP INDEX "_experiences_v_rels_categories_id_idx";
  DROP INDEX "_experiences_v_rels_tags_id_idx";
  DROP INDEX "articles_rels_categories_id_idx";
  DROP INDEX "articles_rels_tags_id_idx";
  DROP INDEX "_articles_v_rels_categories_id_idx";
  DROP INDEX "_articles_v_rels_tags_id_idx";
  DROP INDEX "pages_rels_categories_id_idx";
  DROP INDEX "pages_rels_tags_id_idx";
  DROP INDEX "_pages_v_rels_categories_id_idx";
  DROP INDEX "_pages_v_rels_tags_id_idx";
  DROP INDEX "payload_locked_documents_rels_categories_id_idx";
  DROP INDEX "payload_locked_documents_rels_tags_id_idx";
  ALTER TABLE "tours_rels" DROP COLUMN "categories_id";
  ALTER TABLE "tours_rels" DROP COLUMN "tags_id";
  ALTER TABLE "_tours_v_rels" DROP COLUMN "categories_id";
  ALTER TABLE "_tours_v_rels" DROP COLUMN "tags_id";
  ALTER TABLE "destinations_rels" DROP COLUMN "categories_id";
  ALTER TABLE "destinations_rels" DROP COLUMN "tags_id";
  ALTER TABLE "_destinations_v_rels" DROP COLUMN "categories_id";
  ALTER TABLE "_destinations_v_rels" DROP COLUMN "tags_id";
  ALTER TABLE "experiences_rels" DROP COLUMN "categories_id";
  ALTER TABLE "experiences_rels" DROP COLUMN "tags_id";
  ALTER TABLE "_experiences_v_rels" DROP COLUMN "categories_id";
  ALTER TABLE "_experiences_v_rels" DROP COLUMN "tags_id";
  ALTER TABLE "articles_rels" DROP COLUMN "categories_id";
  ALTER TABLE "articles_rels" DROP COLUMN "tags_id";
  ALTER TABLE "_articles_v_rels" DROP COLUMN "categories_id";
  ALTER TABLE "_articles_v_rels" DROP COLUMN "tags_id";
  ALTER TABLE "pages_rels" DROP COLUMN "categories_id";
  ALTER TABLE "pages_rels" DROP COLUMN "tags_id";
  ALTER TABLE "_pages_v_rels" DROP COLUMN "categories_id";
  ALTER TABLE "_pages_v_rels" DROP COLUMN "tags_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "categories_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "tags_id";
  DROP TABLE "_categories_v", "_tags_v", "categories", "tags";
  DROP TYPE "public"."enum_categories_status";
  DROP TYPE "public"."enum__categories_v_version_status";
  DROP TYPE "public"."enum__categories_v_published_locale";
  DROP TYPE "public"."enum_tags_status";
  DROP TYPE "public"."enum__tags_v_version_status";
  DROP TYPE "public"."enum__tags_v_published_locale";`)
}
