import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// El administrador más antiguo pasa a ser el principal. El índice, escrito a mano, impide que haya dos.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" ADD COLUMN "principal" boolean DEFAULT false;
   ALTER TABLE "users" ADD COLUMN "email_verified_at" timestamp(3) with time zone;
   UPDATE "users" SET "principal" = true
     WHERE "id" = (SELECT "id" FROM "users" WHERE "role" = 'admin' ORDER BY "created_at", "id" LIMIT 1);
   CREATE UNIQUE INDEX "users_un_principal" ON "users" ("principal") WHERE "principal";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "users_un_principal";
   ALTER TABLE "users" DROP COLUMN "principal";
   ALTER TABLE "users" DROP COLUMN "email_verified_at";`)
}
