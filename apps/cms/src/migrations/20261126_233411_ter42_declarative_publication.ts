import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { declarativeFingerprint } from '../declarative/evidence.ts'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

/** TER-42: editorial publication and governed public exposure of declarative
 * records. Additive and fail closed: every existing field becomes private
 * (`is_public` false), no type version is exposed, and every existing record is
 * adopted as a private draft. Nothing is approved or published, and no existing
 * editorial revision or fingerprint is touched.
 */
export async function up({ db }: MigrateUpArgs) {
  // Payload-owned storage, from the generated draft. Hand-adjusted: RESTRICT
  // deletes, server-assigned columns required, bounded reason.
  await db.execute(sql`
    CREATE TYPE "public"."enum_declarative_exposures_decision" AS ENUM('enable', 'disable');
    ALTER TYPE "public"."enum_editorial_policies_model" ADD VALUE 'declarative-entries';
    CREATE TABLE "declarative_exposures" (
      "id" serial PRIMARY KEY NOT NULL,
      "definition_id" integer NOT NULL,
      "decision" "enum_declarative_exposures_decision" NOT NULL,
      "reason" varchar NOT NULL CHECK (char_length("reason") BETWEEN 1 AND 500),
      "site_id" integer NOT NULL,
      "actor_id" integer NOT NULL,
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      CONSTRAINT "declarative_exposures_definition_id_declarative_definitions_id_fk" FOREIGN KEY ("definition_id") REFERENCES "public"."declarative_definitions"("id") ON DELETE restrict,
      CONSTRAINT "declarative_exposures_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE restrict,
      CONSTRAINT "declarative_exposures_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict,
      CONSTRAINT "declarative_exposures_same_site_fk" FOREIGN KEY ("definition_id", "site_id") REFERENCES "public"."declarative_definitions"("id", "site_id") ON DELETE restrict
    );
    ALTER TABLE "declarative_definitions_attributes" ADD COLUMN "is_public" boolean DEFAULT false NOT NULL;
    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "declarative_exposures_id" integer;
    CREATE INDEX "declarative_exposures_definition_idx" ON "declarative_exposures" USING btree ("definition_id", "id" DESC);
    CREATE INDEX "declarative_exposures_site_idx" ON "declarative_exposures" USING btree ("site_id");
    CREATE INDEX "declarative_exposures_actor_idx" ON "declarative_exposures" USING btree ("actor_id");
    CREATE INDEX "declarative_exposures_updated_at_idx" ON "declarative_exposures" USING btree ("updated_at");
    CREATE INDEX "declarative_exposures_created_at_idx" ON "declarative_exposures" USING btree ("created_at");
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_declarative_exposures_fk" FOREIGN KEY ("declarative_exposures_id") REFERENCES "public"."declarative_exposures"("id") ON DELETE cascade ON UPDATE no action;
    CREATE INDEX "payload_locked_documents_rels_declarative_exposures_id_idx" ON "payload_locked_documents_rels" USING btree ("declarative_exposures_id");
  `)
  // Authority, four eyes, immutability and lifecycle again in PostgreSQL, so an
  // adapter-level or SQL write cannot skip the collection guard.
  await db.execute(sql`
    CREATE FUNCTION illapa_declarative_exposure_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE actor integer; target declarative_definitions; v_site_key text; v_status text;
    BEGIN
      actor := illapa_declarative_actor();
      IF NEW.actor_id IS DISTINCT FROM actor THEN
        RAISE EXCEPTION 'Attested actor must record the decision' USING ERRCODE = '23514';
      END IF;
      SELECT * INTO target FROM declarative_definitions WHERE id = NEW.definition_id;
      IF NOT FOUND OR target.site_id <> NEW.site_id THEN
        RAISE EXCEPTION 'Same-site definition required' USING ERRCODE = '23514';
      END IF;
      SELECT s.site_id, s.status::text INTO v_site_key, v_status FROM sites s WHERE s.id = NEW.site_id FOR SHARE;
      IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = actor AND (u.role = 'administrator' OR EXISTS (
          SELECT 1 FROM editorial_policy_managers m WHERE m.user_id = u.id AND m.site_key = v_site_key))) THEN
        RAISE EXCEPTION 'Current governance authority required' USING ERRCODE = '23514';
      END IF;
      IF target.created_by = actor THEN
        RAISE EXCEPTION 'Independent governance decision required' USING ERRCODE = '23514';
      END IF;
      IF NEW.decision = 'enable' AND (v_status = 'archived' OR NOT EXISTS (SELECT 1 FROM declarative_definitions_attributes a
          WHERE a._parent_id = NEW.definition_id AND a.is_public)) THEN
        RAISE EXCEPTION 'Exposure requires a writable site and a public field' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER declarative_exposures_lock BEFORE INSERT OR UPDATE OR DELETE ON declarative_exposures
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
    CREATE TRIGGER declarative_exposure_insert BEFORE INSERT ON declarative_exposures
      FOR EACH ROW EXECUTE FUNCTION illapa_declarative_exposure_insert();
    CREATE TRIGGER immutable_declarative_exposures BEFORE UPDATE OR DELETE ON declarative_exposures
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER retained_declarative_exposures BEFORE TRUNCATE ON declarative_exposures
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();

    -- Retirement and archival exist only for declarative records.
    ALTER TABLE editorial_events DROP CONSTRAINT editorial_events_action_check,
      ADD CONSTRAINT editorial_events_action_check CHECK (action IN ('create', 'edit', 'submit', 'approve', 'reject', 'return', 'publish')
        OR collection = 'declarative-entries' AND action IN ('withdraw', 'archive'));

    CREATE FUNCTION illapa_declarative_entry_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM editorial_events WHERE collection = 'declarative-entries'
          AND document_id = OLD.id::text AND action = 'archive') THEN
        RAISE EXCEPTION 'Archived records are frozen' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER declarative_entry_frozen BEFORE UPDATE ON declarative_entries
      FOR EACH ROW EXECUTE FUNCTION illapa_declarative_entry_frozen();
  `)
  // Adopt existing records as private drafts of their current revision. The
  // fingerprint is computed from the immutable audit snapshot of that revision.
  const { rows } = await db.execute<{ id: number; site_id: number; revision: number; definition_id: number; actor_id: number; snapshot: unknown }>(sql`
    SELECT e.id, e.site_id, e.revision::integer AS revision, ev.definition_id, ev.actor_id, ev.snapshot
    FROM declarative_entries e JOIN declarative_events ev ON ev.collection = 'declarative-entries'
      AND ev.document_id = e.id AND ev.revision = e.revision::integer ORDER BY e.id`)
  const { rows: [{ total }] } = await db.execute<{ total: number }>(sql`SELECT count(*)::integer AS total FROM declarative_entries`)
  if (rows.length !== total) throw new Error('Every declarative record needs the audit snapshot of its current revision')
  for (const row of rows) {
    const hash = declarativeFingerprint({ site: row.site_id, entry: row.id, revision: row.revision, definition: row.definition_id, values: row.snapshot })
    await db.execute(sql`INSERT INTO editorial_revisions (collection, document_id, version_id, author_id, site_id, content_hash)
      VALUES ('declarative-entries', ${String(row.id)}, ${String(row.revision)}, ${row.actor_id}, ${row.site_id}, ${hash})`)
    await db.execute(sql`INSERT INTO editorial_resources (collection, document_id, site_id, version_id, author_id, state)
      VALUES ('declarative-entries', ${String(row.id)}, ${row.site_id}, ${String(row.revision)}, ${row.actor_id}, 'draft')`)
  }
}

/** Destroys exposure decisions, declarative workflow evidence and the public
 * markings: attested disposable clones only (see docs/runbooks/POSTGRESQL.md).
 */
export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`
    ALTER TABLE editorial_events DISABLE TRIGGER immutable_editorial_events;
    ALTER TABLE editorial_revisions DISABLE TRIGGER immutable_revisions;
    ALTER TABLE editorial_policies DISABLE TRIGGER immutable_editorial_policies;
    DELETE FROM editorial_events WHERE collection = 'declarative-entries';
    DELETE FROM editorial_resources WHERE collection = 'declarative-entries';
    DELETE FROM editorial_revisions WHERE collection = 'declarative-entries';
    DELETE FROM editorial_policies WHERE model = 'declarative-entries';
    ALTER TABLE editorial_events ENABLE TRIGGER immutable_editorial_events;
    ALTER TABLE editorial_revisions ENABLE TRIGGER immutable_revisions;
    ALTER TABLE editorial_policies ENABLE TRIGGER immutable_editorial_policies;
    ALTER TABLE editorial_events DROP CONSTRAINT editorial_events_action_check,
      ADD CONSTRAINT editorial_events_action_check CHECK (action IN ('create', 'edit', 'submit', 'approve', 'reject', 'return', 'publish'));
    DROP TRIGGER declarative_entry_frozen ON declarative_entries;
    DROP FUNCTION illapa_declarative_entry_frozen();
    ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "declarative_exposures_id";
    DROP TABLE declarative_exposures;
    DROP FUNCTION illapa_declarative_exposure_insert();
    ALTER TABLE "declarative_definitions_attributes" DROP COLUMN "is_public";
    ALTER TABLE "editorial_policies" ALTER COLUMN "model" SET DATA TYPE text;
    DROP TYPE "public"."enum_editorial_policies_model";
    CREATE TYPE "public"."enum_editorial_policies_model" AS ENUM('tours', 'destinations', 'experiences', 'articles', 'pages', 'categories', 'tags', 'site-settings');
    ALTER TABLE "editorial_policies" ALTER COLUMN "model" SET DATA TYPE "public"."enum_editorial_policies_model" USING "model"::"public"."enum_editorial_policies_model";
    DROP TYPE "public"."enum_declarative_exposures_decision";
  `)
}
