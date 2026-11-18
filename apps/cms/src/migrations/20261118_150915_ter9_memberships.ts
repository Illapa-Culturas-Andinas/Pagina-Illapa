import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_site_memberships_role" AS ENUM('editor', 'reviewer', 'publisher');
  CREATE TABLE "site_memberships" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL,
    "site_id" integer NOT NULL,
    "role" "enum_site_memberships_role" NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "site_memberships_id" integer;
  ALTER TABLE "site_memberships" ADD CONSTRAINT "site_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_memberships" ADD CONSTRAINT "site_memberships_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "site_memberships_user_idx" ON "site_memberships" USING btree ("user_id");
  CREATE INDEX "site_memberships_site_idx" ON "site_memberships" USING btree ("site_id");
  CREATE INDEX "site_memberships_updated_at_idx" ON "site_memberships" USING btree ("updated_at");
  CREATE INDEX "site_memberships_created_at_idx" ON "site_memberships" USING btree ("created_at");
  CREATE UNIQUE INDEX "user_site_role_idx" ON "site_memberships" USING btree ("user_id","site_id","role");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_site_memberships_fk" FOREIGN KEY ("site_memberships_id") REFERENCES "public"."site_memberships"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_site_memberships_id_idx" ON "payload_locked_documents_rels" USING btree ("site_memberships_id");`)
  await db.execute(sql`
    CREATE TABLE editorial_revisions (
      collection text NOT NULL, document_id text NOT NULL, version_id text NOT NULL,
      author_id integer NOT NULL, site_id integer NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
      content_hash text NOT NULL CHECK (content_hash ~ '^[a-f0-9]{64}$'),
      created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      PRIMARY KEY (collection, document_id, version_id)
    );
    CREATE TABLE editorial_resources (
      collection text NOT NULL, document_id text NOT NULL, site_id integer NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
      version_id text NOT NULL, author_id integer NOT NULL,
      state text NOT NULL CHECK (state IN ('draft','in-review','approved','rejected','published')),
      PRIMARY KEY (collection, document_id),
      FOREIGN KEY (collection, document_id, version_id) REFERENCES editorial_revisions(collection, document_id, version_id)
    );
    CREATE INDEX editorial_resources_site_idx ON editorial_resources(site_id);
    CREATE TABLE editorial_events (
      id bigserial PRIMARY KEY, collection text NOT NULL, document_id text NOT NULL, version_id text NOT NULL,
      actor_id integer NOT NULL, action text NOT NULL CHECK (action IN ('create','edit','submit','approve','reject','return','publish')),
      occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      FOREIGN KEY (collection, document_id, version_id) REFERENCES editorial_revisions(collection, document_id, version_id)
    );
    CREATE INDEX editorial_events_revision_idx ON editorial_events(collection, document_id, version_id, id DESC);
    CREATE TABLE membership_events (
      id bigserial PRIMARY KEY, actor_id integer NOT NULL, operation text NOT NULL,
      user_id integer NOT NULL, site_id integer NOT NULL, role text NOT NULL,
      occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE FUNCTION illapa_immutable_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Editorial evidence is immutable' USING ERRCODE = '23514'; END $$;
    CREATE TRIGGER immutable_revisions BEFORE UPDATE OR DELETE ON editorial_revisions
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER immutable_editorial_events BEFORE UPDATE OR DELETE ON editorial_events
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER immutable_membership_events BEFORE UPDATE OR DELETE ON membership_events
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER illapa_membership_lock BEFORE INSERT OR UPDATE OR DELETE ON site_memberships
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
    CREATE FUNCTION illapa_membership_audit() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE grant_row site_memberships; actor integer;
    BEGIN
      actor := NULLIF(current_setting('illapa.actor', true), '')::integer;
      IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM users WHERE id = actor AND role = 'administrator'
          AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)) THEN
        RAISE EXCEPTION 'Current administrator required' USING ERRCODE = '23514';
      END IF;
      IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'Memberships are immutable'; END IF;
      IF TG_OP = 'DELETE' THEN grant_row := OLD; ELSE grant_row := NEW; END IF;
      IF grant_row.user_id = actor THEN RAISE EXCEPTION 'Self membership change denied'; END IF;
      INSERT INTO membership_events (actor_id, operation, user_id, site_id, role)
        VALUES (actor, TG_OP, grant_row.user_id, grant_row.site_id, grant_row.role);
      RETURN grant_row;
    END $$;
    CREATE TRIGGER illapa_membership_audit BEFORE INSERT OR UPDATE OR DELETE ON site_memberships
      FOR EACH ROW EXECUTE FUNCTION illapa_membership_audit();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  DROP TABLE editorial_events, editorial_resources, editorial_revisions, membership_events;
  DROP TRIGGER illapa_membership_audit ON site_memberships;
  DROP FUNCTION illapa_membership_audit();
  DROP FUNCTION illapa_immutable_evidence();
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_site_memberships_fk";
  DROP TABLE "site_memberships";

  DROP INDEX "payload_locked_documents_rels_site_memberships_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "site_memberships_id";
  DROP TYPE "public"."enum_site_memberships_role";`)
}
