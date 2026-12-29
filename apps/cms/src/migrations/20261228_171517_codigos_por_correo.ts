import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// `login_codes` está escrita a mano: no es una colección de Payload. Guarda la huella del código de acceso
// vigente de cada cuenta (collections/users/emailCode.ts).
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" ADD COLUMN "email_code_enabled" boolean DEFAULT false;
   CREATE TABLE "login_codes" (
   	"user_id" integer PRIMARY KEY NOT NULL,
   	"digest" text NOT NULL,
   	"attempts" integer NOT NULL,
   	"until" timestamp(3) with time zone NOT NULL
   );`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "login_codes";
   ALTER TABLE "users" DROP COLUMN "email_code_enabled";`)
}
