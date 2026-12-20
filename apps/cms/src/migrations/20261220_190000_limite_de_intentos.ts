import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Escrita a mano: la tabla no es una colección de Payload. Guarda las ventanas del límite de intentos
// (inicio de sesión, restablecer contraseña), compartidas por todas las réplicas del CMS. UNLOGGED: si
// el servidor cae se vacía, y no importa.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE UNLOGGED TABLE "rate_limit_windows" (
  	"key" text PRIMARY KEY NOT NULL,
  	"count" integer NOT NULL,
  	"until" timestamp(3) with time zone NOT NULL
  );
  CREATE INDEX "rate_limit_windows_until_idx" ON "rate_limit_windows" USING btree ("until");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE "rate_limit_windows" CASCADE;`)
}
