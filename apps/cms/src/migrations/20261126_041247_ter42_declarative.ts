import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

/** TER-42: stable storage for declarative types and private values. Defining a
 * type afterwards is data only; the application never issues DDL at runtime.
 * Purely additive: no existing row, grant or public route changes.
 */
export async function up({ db }: MigrateUpArgs) {
  // Payload-owned tables, taken from the generated draft. Hand-adjusted to
  // RESTRICT deletes and require server-managed columns.
  await db.execute(sql`
    CREATE TYPE "public"."enum_declarative_definitions_attributes_type" AS ENUM('text', 'textarea', 'integer', 'boolean', 'date', 'select');
    CREATE TABLE "declarative_definitions" (
      "id" serial PRIMARY KEY NOT NULL,
      "site_id" integer NOT NULL,
      "key" varchar NOT NULL CHECK (length("key") <= 48 AND "key" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'),
      "version" numeric NOT NULL CHECK ("version" BETWEEN 1 AND 1000 AND trunc("version") = "version"),
      "label" varchar NOT NULL CHECK (char_length("label") BETWEEN 1 AND 80),
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_by" integer NOT NULL,
      CONSTRAINT "declarative_definitions_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE restrict
    );
    CREATE TABLE "declarative_definitions_attributes" (
      "_order" integer NOT NULL,
      "_parent_id" integer NOT NULL,
      "id" varchar PRIMARY KEY NOT NULL,
      "key" varchar NOT NULL CHECK (
        "key" ~ '^[a-z][a-zA-Z0-9]{0,47}$'
        AND "key" NOT IN ('id', 'site', 'definition', 'revision', 'values', 'createdAt', 'updatedAt',
          'prototype', 'constructor', 'toString', 'toLocaleString', 'valueOf', 'hasOwnProperty',
          'isPrototypeOf', 'propertyIsEnumerable')),
      "label" varchar NOT NULL CHECK (char_length("label") BETWEEN 1 AND 80),
      "type" "enum_declarative_definitions_attributes_type" NOT NULL,
      "required" boolean DEFAULT false NOT NULL,
      "max_length" numeric,
      "min" numeric,
      "max" numeric,
      "options" varchar CHECK (char_length("options") <= 4100),
      CONSTRAINT "declarative_definitions_attributes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."declarative_definitions"("id") ON DELETE restrict,
      CONSTRAINT "declarative_attributes_length_check" CHECK (
        ("type" IN ('text', 'textarea')) = ("max_length" IS NOT NULL)
        AND ("max_length" IS NULL OR (trunc("max_length") = "max_length"
          AND "max_length" BETWEEN 1 AND CASE WHEN "type" = 'text' THEN 500 ELSE 10000 END))),
      CONSTRAINT "declarative_attributes_range_check" CHECK (
        ("type" = 'integer' OR ("min" IS NULL AND "max" IS NULL))
        AND ("min" IS NULL OR (trunc("min") = "min" AND "min" BETWEEN -2147483647 AND 2147483647))
        AND ("max" IS NULL OR (trunc("max") = "max" AND "max" BETWEEN -2147483647 AND 2147483647))
        AND ("min" IS NULL OR "max" IS NULL OR "min" <= "max")),
      CONSTRAINT "declarative_attributes_options_check" CHECK (("type" = 'select') = ("options" IS NOT NULL))
    );
    CREATE TABLE "declarative_entries" (
      "id" serial PRIMARY KEY NOT NULL,
      "site_id" integer NOT NULL,
      "definition_id" integer NOT NULL,
      "revision" numeric NOT NULL CHECK ("revision" >= 1 AND trunc("revision") = "revision"),
      "values" jsonb NOT NULL CHECK (jsonb_typeof("values") = 'object' AND octet_length("values"::text) <= 131072),
      "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
      CONSTRAINT "declarative_entries_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE restrict,
      CONSTRAINT "declarative_entries_definition_id_declarative_definitions_id_fk" FOREIGN KEY ("definition_id") REFERENCES "public"."declarative_definitions"("id") ON DELETE restrict
    );
    CREATE INDEX "declarative_definitions_attributes_order_idx" ON "declarative_definitions_attributes" USING btree ("_order");
    CREATE INDEX "declarative_definitions_attributes_parent_id_idx" ON "declarative_definitions_attributes" USING btree ("_parent_id");
    CREATE UNIQUE INDEX "declarative_attributes_key_uidx" ON "declarative_definitions_attributes" ("_parent_id", "key");
    CREATE INDEX "declarative_definitions_site_idx" ON "declarative_definitions" USING btree ("site_id");
    CREATE INDEX "declarative_definitions_updated_at_idx" ON "declarative_definitions" USING btree ("updated_at");
    CREATE INDEX "declarative_definitions_created_at_idx" ON "declarative_definitions" USING btree ("created_at");
    CREATE UNIQUE INDEX "site_key_version_idx" ON "declarative_definitions" USING btree ("site_id","key","version");
    CREATE UNIQUE INDEX "declarative_definitions_id_site_uidx" ON "declarative_definitions" ("id", "site_id");
    ALTER TABLE "declarative_entries" ADD CONSTRAINT "declarative_entries_same_site_fk"
      FOREIGN KEY ("definition_id", "site_id") REFERENCES "public"."declarative_definitions"("id", "site_id") ON DELETE restrict;
    CREATE INDEX "declarative_entries_site_idx" ON "declarative_entries" USING btree ("site_id");
    CREATE INDEX "declarative_entries_definition_idx" ON "declarative_entries" USING btree ("definition_id");
    CREATE INDEX "declarative_entries_updated_at_idx" ON "declarative_entries" USING btree ("updated_at");
    CREATE INDEX "declarative_entries_created_at_idx" ON "declarative_entries" USING btree ("created_at");
    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "declarative_definitions_id" integer;
    ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "declarative_entries_id" integer;
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_declarative_definitions_fk" FOREIGN KEY ("declarative_definitions_id") REFERENCES "public"."declarative_definitions"("id") ON DELETE cascade;
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_declarative_entries_fk" FOREIGN KEY ("declarative_entries_id") REFERENCES "public"."declarative_entries"("id") ON DELETE cascade;
    CREATE INDEX "payload_locked_documents_rels_declarative_definitions_id_idx" ON "payload_locked_documents_rels" USING btree ("declarative_definitions_id");
    CREATE INDEX "payload_locked_documents_rels_declarative_entries_id_idx" ON "payload_locked_documents_rels" USING btree ("declarative_entries_id");
  `)
  // Authority, lifecycle, immutability and the audit ledger are enforced here
  // too, so adapter-level writes cannot skip them.
  await db.execute(sql`
    CREATE TABLE declarative_events (
      id bigserial PRIMARY KEY,
      collection text NOT NULL CHECK (collection IN ('declarative-definitions', 'declarative-entries')),
      document_id integer NOT NULL, site_id integer NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
      actor_id integer NOT NULL, operation text NOT NULL CHECK (operation IN ('create', 'update')),
      definition_id integer NOT NULL REFERENCES declarative_definitions(id), revision integer NOT NULL CHECK (revision >= 1),
      snapshot jsonb NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      UNIQUE (collection, document_id, revision)
    );
    CREATE INDEX declarative_events_site_idx ON declarative_events (site_id, id DESC);

    CREATE FUNCTION illapa_declarative_actor() RETURNS integer LANGUAGE plpgsql AS $$
    DECLARE actor integer;
    BEGIN
      actor := NULLIF(current_setting('illapa.declarative_actor', true), '')::integer;
      IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM users WHERE id = actor
          AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)) THEN
        RAISE EXCEPTION 'Current declarative actor required' USING ERRCODE = '23514';
      END IF;
      RETURN actor;
    END $$;

    CREATE FUNCTION illapa_declarative_definition_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE actor integer;
    BEGIN
      actor := illapa_declarative_actor();
      IF NOT EXISTS (SELECT 1 FROM users WHERE id = actor AND role = 'administrator') THEN
        RAISE EXCEPTION 'Current administrator required' USING ERRCODE = '23514';
      END IF;
      PERFORM 1 FROM sites WHERE id = NEW.site_id AND status <> 'archived' FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Writable site required' USING ERRCODE = '23514'; END IF;
      IF NEW.version <> (SELECT COALESCE(max(version), 0) + 1 FROM declarative_definitions
          WHERE site_id = NEW.site_id AND key = NEW.key) THEN
        RAISE EXCEPTION 'Next definition version required' USING ERRCODE = '23514';
      END IF;
      NEW.created_by := actor;
      RETURN NEW;
    END $$;

    -- Field rows may only be written before the version is sealed by its event.
    CREATE FUNCTION illapa_declarative_attribute_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE option_count integer; distinct_count integer; invalid_count integer;
    BEGIN
      IF EXISTS (SELECT 1 FROM declarative_events
          WHERE collection = 'declarative-definitions' AND document_id = NEW._parent_id) THEN
        RAISE EXCEPTION 'Definition version is sealed' USING ERRCODE = '23514';
      END IF;
      IF NEW.type = 'select' THEN
        SELECT count(*), count(DISTINCT option), count(*) FILTER (WHERE char_length(option) NOT BETWEEN 1 AND 80
            OR option <> btrim(option) OR option ~ '[[:cntrl:]]')
          INTO option_count, distinct_count, invalid_count
          FROM unnest(string_to_array(NEW.options, E'\n')) AS option;
        IF option_count NOT BETWEEN 1 AND 50 OR distinct_count <> option_count OR invalid_count <> 0 THEN
          RAISE EXCEPTION 'Select options must be 1 to 50 unique lines of at most 80 characters'
            USING ERRCODE = '23514';
        END IF;
      END IF;
      RETURN NEW;
    END $$;

    -- Deferred to commit so the snapshot includes the child field rows.
    CREATE FUNCTION illapa_declarative_definition_seal() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE total integer; attributes jsonb;
    BEGIN
      SELECT count(*), jsonb_agg(to_jsonb(a) - 'id' - '_parent_id' ORDER BY a._order) INTO total, attributes
        FROM declarative_definitions_attributes a WHERE a._parent_id = NEW.id;
      IF total NOT BETWEEN 1 AND 30 THEN
        RAISE EXCEPTION 'Definition requires 1 to 30 fields' USING ERRCODE = '23514';
      END IF;
      INSERT INTO declarative_events (collection, document_id, site_id, actor_id, operation, definition_id, revision, snapshot)
        VALUES ('declarative-definitions', NEW.id, NEW.site_id, NEW.created_by, 'create', NEW.id, NEW.version,
          jsonb_build_object('key', NEW.key, 'label', NEW.label, 'attributes', attributes));
      RETURN NULL;
    END $$;

    CREATE FUNCTION illapa_declarative_entry_write() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE actor integer; target declarative_definitions; previous declarative_definitions;
    BEGIN
      actor := illapa_declarative_actor();
      IF NOT EXISTS (SELECT 1 FROM site_memberships
          WHERE user_id = actor AND site_id = NEW.site_id AND role = 'editor') THEN
        RAISE EXCEPTION 'Current site editor required' USING ERRCODE = '23514';
      END IF;
      PERFORM 1 FROM sites WHERE id = NEW.site_id AND status <> 'archived' FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Writable site required' USING ERRCODE = '23514'; END IF;
      IF TG_OP = 'INSERT' THEN
        IF NEW.revision <> 1 THEN RAISE EXCEPTION 'Initial revision required' USING ERRCODE = '23514'; END IF;
      ELSIF NEW.id <> OLD.id OR NEW.site_id <> OLD.site_id OR NEW.revision <> OLD.revision + 1 THEN
        RAISE EXCEPTION 'Stable identity and next revision required' USING ERRCODE = '23514';
      END IF;
      IF TG_OP = 'INSERT' OR NEW.definition_id IS DISTINCT FROM OLD.definition_id THEN
        SELECT * INTO target FROM declarative_definitions WHERE id = NEW.definition_id AND site_id = NEW.site_id;
        IF NOT FOUND OR EXISTS (SELECT 1 FROM declarative_definitions
            WHERE site_id = target.site_id AND key = target.key AND version > target.version) THEN
          RAISE EXCEPTION 'Latest same-site definition required' USING ERRCODE = '23514';
        END IF;
        IF TG_OP = 'UPDATE' THEN
          SELECT * INTO previous FROM declarative_definitions WHERE id = OLD.definition_id;
          IF previous.key <> target.key OR previous.version >= target.version THEN
            RAISE EXCEPTION 'Entries only move forward within their type' USING ERRCODE = '23514';
          END IF;
        END IF;
      END IF;
      RETURN NEW;
    END $$;

    CREATE FUNCTION illapa_declarative_entry_audit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO declarative_events (collection, document_id, site_id, actor_id, operation, definition_id, revision, snapshot)
        VALUES ('declarative-entries', NEW.id, NEW.site_id, illapa_declarative_actor(),
          CASE TG_OP WHEN 'INSERT' THEN 'create' ELSE 'update' END, NEW.definition_id, NEW.revision, NEW."values");
      RETURN NULL;
    END $$;

    CREATE TRIGGER declarative_definitions_lock BEFORE INSERT OR UPDATE OR DELETE ON declarative_definitions
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
    CREATE TRIGGER declarative_attributes_lock BEFORE INSERT OR UPDATE OR DELETE ON declarative_definitions_attributes
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
    CREATE TRIGGER declarative_entries_lock BEFORE INSERT OR UPDATE OR DELETE ON declarative_entries
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();

    CREATE TRIGGER declarative_definition_insert BEFORE INSERT ON declarative_definitions
      FOR EACH ROW EXECUTE FUNCTION illapa_declarative_definition_insert();
    CREATE CONSTRAINT TRIGGER declarative_definition_seal AFTER INSERT ON declarative_definitions
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION illapa_declarative_definition_seal();
    CREATE TRIGGER declarative_attribute_insert BEFORE INSERT ON declarative_definitions_attributes
      FOR EACH ROW EXECUTE FUNCTION illapa_declarative_attribute_insert();
    CREATE TRIGGER declarative_entry_write BEFORE INSERT OR UPDATE ON declarative_entries
      FOR EACH ROW EXECUTE FUNCTION illapa_declarative_entry_write();
    CREATE TRIGGER declarative_entry_audit AFTER INSERT OR UPDATE ON declarative_entries
      FOR EACH ROW EXECUTE FUNCTION illapa_declarative_entry_audit();

    CREATE TRIGGER immutable_declarative_definitions BEFORE UPDATE OR DELETE ON declarative_definitions
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER immutable_declarative_attributes BEFORE UPDATE OR DELETE ON declarative_definitions_attributes
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER immutable_declarative_entry_identity BEFORE DELETE ON declarative_entries
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER immutable_declarative_events BEFORE UPDATE OR DELETE ON declarative_events
      FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER retained_declarative_definitions BEFORE TRUNCATE ON declarative_definitions
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER retained_declarative_attributes BEFORE TRUNCATE ON declarative_definitions_attributes
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER retained_declarative_entries BEFORE TRUNCATE ON declarative_entries
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TRIGGER retained_declarative_events BEFORE TRUNCATE ON declarative_events
      FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
  `)
}

/** Destroys definitions, values and their audit: attested disposable clones only. */
export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`
    ALTER TABLE "payload_locked_documents_rels"
      DROP COLUMN "declarative_definitions_id", DROP COLUMN "declarative_entries_id";
    DROP TABLE declarative_events, declarative_entries, declarative_definitions_attributes, declarative_definitions;
    DROP FUNCTION illapa_declarative_entry_audit();
    DROP FUNCTION illapa_declarative_entry_write();
    DROP FUNCTION illapa_declarative_definition_seal();
    DROP FUNCTION illapa_declarative_attribute_insert();
    DROP FUNCTION illapa_declarative_definition_insert();
    DROP FUNCTION illapa_declarative_actor();
    DROP TYPE "public"."enum_declarative_definitions_attributes_type";
  `)
}
