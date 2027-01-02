import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "crawls" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"site_id" integer NOT NULL,
  	"pages" numeric NOT NULL,
  	"issues" jsonb NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "sites" ADD COLUMN "measurement_search_console" varchar;
  ALTER TABLE "sites" ADD COLUMN "measurement_analytics_property" varchar;
  ALTER TABLE "sites" ADD COLUMN "measurement_address" varchar;
  ALTER TABLE "sites" ADD COLUMN "measurement_tag_manager" varchar;
  ALTER TABLE "sites" ADD COLUMN "measurement_analytics_tag" varchar;
  ALTER TABLE "sites" ADD COLUMN "measurement_clarity" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "crawls_id" integer;
  ALTER TABLE "crawls" ADD CONSTRAINT "crawls_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "crawls_site_idx" ON "crawls" USING btree ("site_id");
  CREATE INDEX "crawls_updated_at_idx" ON "crawls" USING btree ("updated_at");
  CREATE INDEX "crawls_created_at_idx" ON "crawls" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_crawls_fk" FOREIGN KEY ("crawls_id") REFERENCES "public"."crawls"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_crawls_id_idx" ON "payload_locked_documents_rels" USING btree ("crawls_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "crawls" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "crawls" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_crawls_fk";
  
  DROP INDEX "payload_locked_documents_rels_crawls_id_idx";
  ALTER TABLE "sites" DROP COLUMN "measurement_search_console";
  ALTER TABLE "sites" DROP COLUMN "measurement_analytics_property";
  ALTER TABLE "sites" DROP COLUMN "measurement_address";
  ALTER TABLE "sites" DROP COLUMN "measurement_tag_manager";
  ALTER TABLE "sites" DROP COLUMN "measurement_analytics_tag";
  ALTER TABLE "sites" DROP COLUMN "measurement_clarity";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "crawls_id";`)
}
