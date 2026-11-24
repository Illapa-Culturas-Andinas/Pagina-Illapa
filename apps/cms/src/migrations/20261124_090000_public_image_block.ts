import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

/** One native, versioned Page block. No public binary route is created here. */
export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    CREATE TABLE "pages_blocks_governed_image" (
      "_order" integer NOT NULL, "_parent_id" integer NOT NULL, "_path" text NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL, "heading" varchar, "image_id" integer,
      "block_name" varchar,
      CONSTRAINT "pages_blocks_governed_image_parent_fk" FOREIGN KEY ("_parent_id") REFERENCES "pages"("id") ON DELETE cascade,
      CONSTRAINT "pages_blocks_governed_image_image_fk" FOREIGN KEY ("image_id") REFERENCES "media"("id") ON DELETE restrict
    );
    CREATE TABLE "_pages_v_blocks_governed_image" (
      "_order" integer NOT NULL, "_parent_id" integer NOT NULL, "_path" text NOT NULL,
      "id" serial PRIMARY KEY NOT NULL, "heading" varchar, "image_id" integer,
      "_uuid" varchar, "block_name" varchar,
      CONSTRAINT "_pages_v_blocks_governed_image_parent_fk" FOREIGN KEY ("_parent_id") REFERENCES "_pages_v"("id") ON DELETE cascade,
      CONSTRAINT "_pages_v_blocks_governed_image_image_fk" FOREIGN KEY ("image_id") REFERENCES "media"("id") ON DELETE restrict
    );
    CREATE INDEX "pages_blocks_governed_image_order_idx" ON "pages_blocks_governed_image" ("_order");
    CREATE INDEX "pages_blocks_governed_image_parent_idx" ON "pages_blocks_governed_image" ("_parent_id");
    CREATE INDEX "pages_blocks_governed_image_path_idx" ON "pages_blocks_governed_image" ("_path");
    CREATE INDEX "pages_blocks_governed_image_image_idx" ON "pages_blocks_governed_image" ("image_id");
    CREATE INDEX "_pages_v_blocks_governed_image_order_idx" ON "_pages_v_blocks_governed_image" ("_order");
    CREATE INDEX "_pages_v_blocks_governed_image_parent_idx" ON "_pages_v_blocks_governed_image" ("_parent_id");
    CREATE INDEX "_pages_v_blocks_governed_image_path_idx" ON "_pages_v_blocks_governed_image" ("_path");
    CREATE INDEX "_pages_v_blocks_governed_image_image_idx" ON "_pages_v_blocks_governed_image" ("image_id");
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`DROP TABLE "_pages_v_blocks_governed_image", "pages_blocks_governed_image"`)
}
