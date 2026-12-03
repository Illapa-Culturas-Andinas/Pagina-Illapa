import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_editorial_policies_model" AS ENUM('tours', 'destinations', 'experiences', 'articles', 'pages', 'categories', 'tags', 'site-settings');
  CREATE TYPE "public"."enum_policy_delegations_decision" AS ENUM('grant', 'revoke');
  CREATE TABLE "editorial_policies" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_key" varchar NOT NULL,
    "model" "enum_editorial_policies_model" NOT NULL,
    "revision" numeric NOT NULL,
    "reviewers" numeric DEFAULT 1 NOT NULL,
    "independent_publisher" boolean DEFAULT false,
    "actor" numeric,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE "policy_delegations" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_key" varchar NOT NULL,
    "user_id" integer NOT NULL,
    "decision" "enum_policy_delegations_decision" NOT NULL,
    "actor" numeric,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "editorial_policies_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "policy_delegations_id" integer;
  ALTER TABLE "policy_delegations" ADD CONSTRAINT "policy_delegations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
  CREATE INDEX "editorial_policies_updated_at_idx" ON "editorial_policies" USING btree ("updated_at");
  CREATE INDEX "editorial_policies_created_at_idx" ON "editorial_policies" USING btree ("created_at");
  CREATE UNIQUE INDEX "siteKey_model_revision_idx" ON "editorial_policies" USING btree ("site_key","model","revision");
  CREATE INDEX "policy_delegations_user_idx" ON "policy_delegations" USING btree ("user_id");
  CREATE INDEX "policy_delegations_updated_at_idx" ON "policy_delegations" USING btree ("updated_at");
  CREATE INDEX "policy_delegations_created_at_idx" ON "policy_delegations" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_editorial_policies_fk" FOREIGN KEY ("editorial_policies_id") REFERENCES "public"."editorial_policies"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_policy_delegations_fk" FOREIGN KEY ("policy_delegations_id") REFERENCES "public"."policy_delegations"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_editorial_policies_id_idx" ON "payload_locked_documents_rels" USING btree ("editorial_policies_id");
  CREATE INDEX "payload_locked_documents_rels_policy_delegations_id_idx" ON "payload_locked_documents_rels" USING btree ("policy_delegations_id");`)
  await db.execute(sql`

   CREATE TYPE "public"."enum_editorial_policies_extra_reviewer_role" AS ENUM('editor', 'publisher');
  ALTER TABLE "editorial_policies" ADD COLUMN "extra_reviewer_role" "enum_editorial_policies_extra_reviewer_role";
  ALTER TABLE "editorial_policies" ADD COLUMN "review_only" boolean DEFAULT false;
    ALTER TABLE editorial_policies ADD FOREIGN KEY (site_key) REFERENCES sites(site_id),
      ADD CHECK (reviewers = trunc(reviewers) AND reviewers BETWEEN 1 AND 8),
      ADD CHECK (revision = trunc(revision) AND revision BETWEEN 1 AND 2147483647),
      ALTER COLUMN actor SET NOT NULL;
    ALTER TABLE policy_delegations ADD FOREIGN KEY (site_key) REFERENCES sites(site_id),
      ADD CHECK (actor <> user_id), ALTER COLUMN actor SET NOT NULL;
    CREATE INDEX policy_delegate_scope_idx ON policy_delegations(user_id,site_key,id DESC);
    CREATE VIEW editorial_policy_managers AS SELECT d.user_id,d.site_key FROM
      (SELECT DISTINCT ON (user_id,site_key) user_id,site_key,decision FROM policy_delegations
       ORDER BY user_id,site_key,id DESC) d JOIN users u ON u.id=d.user_id
      WHERE d.decision='grant' AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP);
    CREATE TRIGGER immutable_policy_delegations BEFORE UPDATE OR DELETE ON policy_delegations
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER immutable_editorial_policies BEFORE UPDATE OR DELETE ON editorial_policies
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    ALTER TABLE editorial_events ADD COLUMN policy_id integer REFERENCES editorial_policies(id);
    -- Defense in depth for writes that never reach the collection hooks.
    CREATE FUNCTION illapa_governance_authority() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = NEW.actor
          AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)
          AND (u.role = 'administrator' OR TG_TABLE_NAME = 'editorial_policies' AND EXISTS (
            SELECT 1 FROM editorial_policy_managers m WHERE m.user_id = u.id AND m.site_key = NEW.site_key))) THEN
        RAISE EXCEPTION 'Current governance authority required' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER illapa_policy_lock BEFORE INSERT ON editorial_policies
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
    CREATE TRIGGER illapa_delegation_lock BEFORE INSERT ON policy_delegations
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
    CREATE TRIGGER illapa_policy_authority BEFORE INSERT ON editorial_policies
      FOR EACH ROW EXECUTE FUNCTION illapa_governance_authority();
    CREATE TRIGGER illapa_delegation_authority BEFORE INSERT ON policy_delegations
      FOR EACH ROW EXECUTE FUNCTION illapa_governance_authority();
    CREATE TRIGGER immutable_policies_truncate BEFORE TRUNCATE ON editorial_policies
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER immutable_delegations_truncate BEFORE TRUNCATE ON policy_delegations
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
    DROP VIEW editorial_policy_managers;
    ALTER TABLE editorial_events DROP COLUMN policy_id;
    ALTER TABLE payload_locked_documents_rels DROP COLUMN editorial_policies_id, DROP COLUMN policy_delegations_id;
    DROP TABLE policy_delegations, editorial_policies;
    DROP FUNCTION illapa_governance_authority();
    DROP TYPE enum_editorial_policies_extra_reviewer_role, enum_policy_delegations_decision, enum_editorial_policies_model;
  `)
}
