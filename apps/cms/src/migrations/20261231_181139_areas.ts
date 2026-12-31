import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Las tres áreas de partida nacen con todos los sitios que haya. Escrito a mano: su alta y, al volver atrás, los
// jefes, que pasan a ser editores.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_users_role" ADD VALUE 'lead' BEFORE 'editor';
  CREATE TABLE "areas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"uses_api" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "areas_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"sites_id" integer
  );
  
  ALTER TABLE "users" ADD COLUMN "area_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "areas_id" integer;
  ALTER TABLE "areas_rels" ADD CONSTRAINT "areas_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."areas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "areas_rels" ADD CONSTRAINT "areas_rels_sites_fk" FOREIGN KEY ("sites_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "areas_name_idx" ON "areas" USING btree ("name");
  CREATE INDEX "areas_updated_at_idx" ON "areas" USING btree ("updated_at");
  CREATE INDEX "areas_created_at_idx" ON "areas" USING btree ("created_at");
  CREATE INDEX "areas_rels_order_idx" ON "areas_rels" USING btree ("order");
  CREATE INDEX "areas_rels_parent_idx" ON "areas_rels" USING btree ("parent_id");
  CREATE INDEX "areas_rels_path_idx" ON "areas_rels" USING btree ("path");
  CREATE INDEX "areas_rels_sites_id_idx" ON "areas_rels" USING btree ("sites_id");
  ALTER TABLE "users" ADD CONSTRAINT "users_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_areas_fk" FOREIGN KEY ("areas_id") REFERENCES "public"."areas"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "users_area_idx" ON "users" USING btree ("area_id");
  CREATE INDEX "payload_locked_documents_rels_areas_id_idx" ON "payload_locked_documents_rels" USING btree ("areas_id");
  INSERT INTO "areas" ("name", "uses_api") VALUES ('Marketing', false), ('Ventas', false), ('Desarrollo', true);
  INSERT INTO "areas_rels" ("order", "parent_id", "path", "sites_id")
    SELECT row_number() OVER (PARTITION BY "areas"."id" ORDER BY "sites"."id"), "areas"."id", 'sites', "sites"."id"
    FROM "areas" CROSS JOIN "sites";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "areas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "areas_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "areas" CASCADE;
  DROP TABLE "areas_rels" CASCADE;
  ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_area_id_areas_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_areas_fk";
  
  UPDATE "users" SET "role" = 'editor' WHERE "role" = 'lead';
  ALTER TABLE "users" ALTER COLUMN "role" SET DATA TYPE text;
  ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'editor'::text;
  DROP TYPE "public"."enum_users_role";
  CREATE TYPE "public"."enum_users_role" AS ENUM('admin', 'editor');
  ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'editor'::"public"."enum_users_role";
  ALTER TABLE "users" ALTER COLUMN "role" SET DATA TYPE "public"."enum_users_role" USING "role"::"public"."enum_users_role";
  DROP INDEX "users_area_idx";
  DROP INDEX "payload_locked_documents_rels_areas_id_idx";
  ALTER TABLE "users" DROP COLUMN "area_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "areas_id";`)
}
