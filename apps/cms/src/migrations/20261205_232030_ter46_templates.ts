/** TER-46 · Global linked templates (ADR-009, proposed).
 *
 * Payload schema (generated): the `templates` collection (working draft of the
 * structure), the `template` relation of pages and, on every page block, the
 * instance fields (instance_id, slot, placement, anchor, hidden). Every column
 * is nullable or defaults to the neutral value (hidden = false), so no existing
 * row changes meaning: pages stay free pages with the same public output, and
 * the approved fingerprints verify unchanged (editorial/fingerprint.ts v2).
 *
 * Evidence (hand written): immutable revisions, decisions and publications of
 * templates, the state pointer and the page ↔ template ledger, guarded for the
 * runtime role by triggers with a fixed actor (current global template
 * authority) and the TER-34 application attestation.
 *
 * Additive, push:false. down only on an attested disposable database.
 */
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TYPE "public"."enum_templates_slots_type" AS ENUM('heading', 'rich-text', 'faq', 'governed-image', 'video', 'gallery', 'list', 'links', 'itinerary', 'table', 'cta', 'selection', 'hero');
  CREATE TYPE "public"."enum_templates_mode" AS ENUM('fixed', 'flexible');
  CREATE TABLE "templates_slots" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "slot_id" varchar NOT NULL,
    "type" "enum_templates_slots_type" NOT NULL,
    "schema_version" numeric NOT NULL,
    "label" varchar NOT NULL,
    "source_page" varchar,
    "source_instance" varchar
  );

  CREATE TABLE "templates" (
    "id" serial PRIMARY KEY NOT NULL,
    "title" varchar NOT NULL,
    "description" varchar,
    "mode" "enum_templates_mode" DEFAULT 'flexible' NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "pages_blocks_heading" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_heading" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_heading" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_heading" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_heading" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_rich_text" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_rich_text" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_rich_text" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_rich_text" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_rich_text" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_faq" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_faq" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_faq" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_faq" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_faq" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_governed_image" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_governed_image" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_governed_image" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_governed_image" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_governed_image" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_video" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_video" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_video" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_video" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_video" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_gallery" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_gallery" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_gallery" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_gallery" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_gallery" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_list" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_list" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_list" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_list" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_list" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_links" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_links" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_links" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_links" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_links" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_itinerary" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_itinerary" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_itinerary" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_itinerary" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_itinerary" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_table" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_table" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_table" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_table" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_table" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_cta" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_cta" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_cta" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_cta" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_cta" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_selection" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_selection" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_selection" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_selection" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_selection" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_hero" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_hero" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_hero" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_hero" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_hero" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages_blocks_prose" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "pages_blocks_prose" ADD COLUMN "slot" varchar;
  ALTER TABLE "pages_blocks_prose" ADD COLUMN "placement" varchar;
  ALTER TABLE "pages_blocks_prose" ADD COLUMN "anchor" varchar;
  ALTER TABLE "pages_blocks_prose" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "pages" ADD COLUMN "template_id" integer;
  ALTER TABLE "_pages_v_blocks_heading" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_heading" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_heading" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_heading" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_heading" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_rich_text" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_rich_text" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_rich_text" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_rich_text" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_rich_text" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_faq" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_faq" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_faq" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_faq" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_faq" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_governed_image" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_governed_image" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_governed_image" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_governed_image" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_governed_image" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_video" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_video" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_video" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_video" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_video" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_gallery" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_gallery" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_gallery" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_gallery" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_gallery" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_list" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_list" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_list" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_list" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_list" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_links" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_links" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_links" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_links" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_links" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_itinerary" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_itinerary" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_itinerary" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_itinerary" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_itinerary" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_table" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_table" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_table" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_table" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_table" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_cta" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_cta" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_cta" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_cta" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_cta" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_selection" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_selection" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_selection" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_selection" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_selection" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_hero" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_hero" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_hero" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_hero" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_hero" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v_blocks_prose" ADD COLUMN "instance_id" varchar;
  ALTER TABLE "_pages_v_blocks_prose" ADD COLUMN "slot" varchar;
  ALTER TABLE "_pages_v_blocks_prose" ADD COLUMN "placement" varchar;
  ALTER TABLE "_pages_v_blocks_prose" ADD COLUMN "anchor" varchar;
  ALTER TABLE "_pages_v_blocks_prose" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "_pages_v" ADD COLUMN "version_template_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "templates_id" integer;
  ALTER TABLE "templates_slots" ADD CONSTRAINT "templates_slots_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."templates"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "templates_slots_order_idx" ON "templates_slots" USING btree ("_order");
  CREATE INDEX "templates_slots_parent_id_idx" ON "templates_slots" USING btree ("_parent_id");
  CREATE INDEX "templates_updated_at_idx" ON "templates" USING btree ("updated_at");
  CREATE INDEX "templates_created_at_idx" ON "templates" USING btree ("created_at");
  ALTER TABLE "pages" ADD CONSTRAINT "pages_template_id_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."templates"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v" ADD CONSTRAINT "_pages_v_version_template_id_templates_id_fk" FOREIGN KEY ("version_template_id") REFERENCES "public"."templates"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_templates_fk" FOREIGN KEY ("templates_id") REFERENCES "public"."templates"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "pages_template_idx" ON "pages" USING btree ("template_id");
  CREATE INDEX "_pages_v_version_version_template_idx" ON "_pages_v" USING btree ("version_template_id");
  CREATE INDEX "payload_locked_documents_rels_templates_id_idx" ON "payload_locked_documents_rels" USING btree ("templates_id");

  -- ---------------------------------------------------------------------------
  -- TER-46/47 evidence. Revisions, decisions and publications of global
  -- templates are append-only; a publication is the exact stored revision.
  CREATE TABLE template_revisions (
    template_id integer NOT NULL REFERENCES templates(id) ON DELETE RESTRICT,
    revision integer NOT NULL CHECK (revision >= 1),
    structure jsonb NOT NULL,
    structure_hash text NOT NULL CHECK (structure_hash ~ '^[0-9a-f]{64}$'),
    title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    description text CHECK (description IS NULL OR length(description) <= 2000),
    author_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    origin text NOT NULL CHECK (origin IN ('create', 'edit', 'restore', 'derive', 'promote')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (template_id, revision),
    CHECK (structure_hash = encode(sha256(convert_to(structure::text, 'UTF8')), 'hex')),
    CHECK (jsonb_typeof(structure) = 'object' AND structure->>'mode' IN ('fixed', 'flexible')
      AND jsonb_typeof(structure->'slots') = 'array' AND jsonb_array_length(structure->'slots') <= 60)
  );
  CREATE TABLE template_resources (
    template_id integer PRIMARY KEY REFERENCES templates(id) ON DELETE RESTRICT,
    revision integer NOT NULL,
    state text NOT NULL CHECK (state IN ('draft', 'in-review', 'approved', 'published', 'rejected')),
    author_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    FOREIGN KEY (template_id, revision) REFERENCES template_revisions(template_id, revision)
  );
  CREATE TABLE template_events (
    id bigserial PRIMARY KEY,
    template_id integer NOT NULL,
    revision integer NOT NULL,
    actor_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    action text NOT NULL CHECK (action IN ('create', 'edit', 'restore', 'derive', 'promote', 'submit', 'approve', 'reject', 'return', 'publish')),
    mode text CHECK (mode IN ('approved', 'direct')),
    detail jsonb,
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK ((action = 'publish') = (mode IS NOT NULL)),
    FOREIGN KEY (template_id, revision) REFERENCES template_revisions(template_id, revision)
  );
  CREATE INDEX template_events_revision ON template_events (template_id, revision, id DESC);
  CREATE TABLE template_publications (
    template_id integer NOT NULL REFERENCES templates(id) ON DELETE RESTRICT,
    version integer NOT NULL CHECK (version >= 1),
    revision integer NOT NULL,
    structure jsonb NOT NULL,
    structure_hash text NOT NULL,
    title text NOT NULL,
    publisher_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    approver_id integer REFERENCES users(id) ON DELETE RESTRICT,
    mode text NOT NULL CHECK (mode IN ('approved', 'direct')),
    impact_hash text NOT NULL CHECK (impact_hash ~ '^[0-9a-f]{64}$'),
    published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (template_id, version),
    UNIQUE (template_id, revision),
    CHECK ((mode = 'approved') = (approver_id IS NOT NULL)),
    CHECK (structure_hash = encode(sha256(convert_to(structure::text, 'UTF8')), 'hex')),
    FOREIGN KEY (template_id, revision) REFERENCES template_revisions(template_id, revision)
  );
  -- Which page revision (working draft or published) links which template, with
  -- the composition it holds: input of the publication impact. version_id is
  -- the native page version; usage is recomputed from it by the guard below.
  CREATE TABLE template_page_links (
    collection text NOT NULL DEFAULT 'pages' CHECK (collection = 'pages'),
    page_id text NOT NULL,
    slot text NOT NULL CHECK (slot IN ('draft', 'published')),
    site_id integer NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
    version_id text NOT NULL CHECK (version_id ~ '^[1-9][0-9]{0,9}$'),
    template_id integer NOT NULL REFERENCES templates(id) ON DELETE RESTRICT,
    usage jsonb NOT NULL CHECK (jsonb_typeof(usage) = 'object'),
    PRIMARY KEY (page_id, slot),
    FOREIGN KEY (collection, page_id) REFERENCES editorial_resources(collection, document_id) ON DELETE RESTRICT
  );
  CREATE INDEX template_page_links_template ON template_page_links (template_id, slot);
  CREATE INDEX template_page_links_site ON template_page_links (site_id, slot);

  -- Fingerprint algorithm of each revision (editorial/fingerprint.ts). Rows
  -- written before this column read 'illapa-content/1' through the default:
  -- nothing is rewritten, and the verifier of version 1 only accepts neutral
  -- composition values.
  ALTER TABLE editorial_revisions ADD COLUMN fingerprint_algorithm text NOT NULL DEFAULT 'illapa-content/1'
    CONSTRAINT editorial_revisions_fingerprint_algorithm_check CHECK (fingerprint_algorithm IN ('illapa-content/1', 'illapa-content/2'));

  -- A template is never deleted: approved page snapshots reference it.
  CREATE FUNCTION illapa_template_undeletable() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN RAISE EXCEPTION 'Global templates are never deleted' USING ERRCODE = '23514'; END
  $fn$;
  CREATE TRIGGER illapa_template_undeletable BEFORE DELETE ON templates FOR EACH ROW EXECUTE FUNCTION illapa_template_undeletable();

  CREATE TRIGGER immutable_template_revisions BEFORE UPDATE OR DELETE ON template_revisions FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER immutable_template_events BEFORE UPDATE OR DELETE ON template_events FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER immutable_template_publications BEFORE UPDATE OR DELETE ON template_publications FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER retained_template_publications BEFORE TRUNCATE ON template_publications FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER retained_template_revisions BEFORE TRUNCATE ON template_revisions FOR EACH STATEMENT EXECUTE FUNCTION illapa_immutable_evidence();
  CREATE TRIGGER illapa_template_revisions_lock BEFORE INSERT ON template_revisions FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_template_events_lock BEFORE INSERT ON template_events FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_template_publications_lock BEFORE INSERT ON template_publications FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_template_resources_lock BEFORE INSERT OR UPDATE OR DELETE ON template_resources FOR EACH STATEMENT EXECUTE FUNCTION illapa_serialize_authority();
  CREATE TRIGGER illapa_event_order BEFORE INSERT ON template_events FOR EACH ROW EXECUTE FUNCTION illapa_event_order();
  ALTER TABLE template_events ALTER COLUMN id DROP DEFAULT;

  -- Single decision point of global template authority in the database. The
  -- capability catalog (templates.manage / templates.publish) replaces its body.
  CREATE FUNCTION illapa_is_template_authority(p_user integer) RETURNS boolean LANGUAGE sql STABLE AS $fn$
    SELECT EXISTS (SELECT 1 FROM users WHERE id = p_user AND role = 'administrator'
      AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP))
  $fn$;

  -- Composition of a native page version, exactly as pageUsage() of
  -- editorial/composition/store.ts records it: every component of
  -- version.sections in stored order, with the values the matcher reads. Block
  -- tables come from the catalog (every _pages_v_blocks_* table with instance
  -- fields), so a new component type needs no change here; its slug is the
  -- table suffix with '-' for '_'.
  CREATE FUNCTION illapa_page_version_usage(p_version text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER AS $fn$
    DECLARE t record; q text := ''; result jsonb;
    BEGIN
      IF p_version IS NULL OR p_version !~ '^[1-9][0-9]{0,9}$' THEN RETURN NULL; END IF;
      FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE '\\_pages\\_v\\_blocks\\_%'
          AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'instance_id' AND NOT a.attisdropped)
          ORDER BY c.relname LOOP
        q := q || CASE WHEN q = '' THEN '' ELSE ' UNION ALL ' END || format(
          'SELECT _order, %L::text AS block_type, instance_id, slot, placement, anchor, hidden FROM public.%I WHERE _parent_id = $1 AND _path = %L',
          replace(substr(t.relname, 17), '_', '-'), t.relname, 'version.sections');
      END LOOP;
      IF q = '' THEN RETURN jsonb_build_object('instances', '[]'::jsonb); END IF;
      EXECUTE 'SELECT coalesce(jsonb_agg(jsonb_build_object(''instanceId'', NULLIF(instance_id, ''''), ''blockType'', block_type,'
        || ' ''slot'', NULLIF(slot, ''''), ''placement'', NULLIF(placement, ''''), ''anchor'', NULLIF(anchor, ''''),'
        || ' ''hidden'', coalesce(hidden, false)) ORDER BY _order), ''[]''::jsonb) FROM (' || q || ') b'
        INTO result USING p_version::integer;
      RETURN jsonb_build_object('instances', result);
    END
  $fn$;

  -- An attested template decision of this revision in the current transaction.
  CREATE FUNCTION illapa_attested_template_event(p_template integer, p_revision integer, p_actions text[]) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
    SELECT EXISTS (SELECT 1 FROM illapa_attestations a WHERE a.tx = pg_current_xact_id()
      AND a.instance = (SELECT nonce FROM illapa_vault.instance) AND a.kind = 'template_events'
      AND a.fields[1] = p_template::text AND a.fields[2] = p_revision::text AND a.fields[4] = ANY (p_actions))
  $fn$;
  -- The attested publish decision a publication row must equal: same revision,
  -- publisher and mode, and the version and impact its signed detail names.
  CREATE FUNCTION illapa_attested_template_publish(p_template integer, p_revision integer, p_actor integer, p_mode text, p_version integer, p_impact text)
  RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
    SELECT EXISTS (SELECT 1 FROM illapa_attestations a WHERE a.tx = pg_current_xact_id()
      AND a.instance = (SELECT nonce FROM illapa_vault.instance) AND a.kind = 'template_events'
      AND a.fields[1] = p_template::text AND a.fields[2] = p_revision::text AND a.fields[3] = p_actor::text
      AND a.fields[4] = 'publish' AND a.fields[5] = p_mode
      AND (a.fields[6]::jsonb)->>'version' = p_version::text AND (a.fields[6]::jsonb)->>'impact' = p_impact)
  $fn$;
  -- An attested revision of this template in the current transaction.
  CREATE FUNCTION illapa_attested_template_revision(p_template integer, p_revision integer) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
    SELECT EXISTS (SELECT 1 FROM illapa_attestations a WHERE a.tx = pg_current_xact_id()
      AND a.instance = (SELECT nonce FROM illapa_vault.instance) AND a.kind = 'template_revisions'
      AND a.fields[1] = p_template::text AND a.fields[2] = p_revision::text)
  $fn$;
  -- An attested revision of this page, native version and site in the current transaction.
  CREATE FUNCTION illapa_attested_page_revision(p_page text, p_version text, p_site integer) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
    SELECT EXISTS (SELECT 1 FROM illapa_attestations a WHERE a.tx = pg_current_xact_id()
      AND a.instance = (SELECT nonce FROM illapa_vault.instance) AND a.kind = 'editorial_revisions'
      AND a.fields[1] = 'pages' AND a.fields[2] = p_page AND a.fields[3] = p_version AND a.fields[5] = p_site::text)
  $fn$;
  -- Native versions of this page attested in the current transaction for a
  -- ledger slot: written revisions ('draft') or publication decisions ('published').
  CREATE FUNCTION illapa_attested_page_versions(p_page text, p_slot text) RETURNS SETOF text
  LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
    SELECT a.fields[3] FROM illapa_attestations a WHERE a.tx = pg_current_xact_id()
      AND a.instance = (SELECT nonce FROM illapa_vault.instance) AND a.fields[1] = 'pages' AND a.fields[2] = p_page
      AND (p_slot = 'draft' AND a.kind = 'editorial_revisions' OR p_slot = 'published' AND a.kind = 'editorial_events' AND a.fields[5] = 'publish')
  $fn$;

  -- Fields per row; src/editorial/composition/attestation.ts signs the same list.
  -- Runtime sessions need: a current global template authority as actor, the
  -- rules below (the same as the command in editorial/composition/templates.ts)
  -- and the application attestation of the row. Schema owner sessions
  -- (migrations, restores) are outside the trust boundary.
  CREATE FUNCTION illapa_template_evidence_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE fields text[]; v_actor integer; v_expected integer; v_author integer; v_hash text; v_structure jsonb; v_title text;
      v_origin text; v_decision text; v_decider integer; v_state text; v_current integer; v_page text; v_version text;
    BEGIN
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NEW; END IF;
      IF TG_TABLE_NAME = 'template_revisions' THEN
        v_actor := NEW.author_id;
        SELECT coalesce(max(revision), 0) + 1 INTO v_expected FROM template_revisions WHERE template_id = NEW.template_id;
        IF NEW.revision <> v_expected THEN RAISE EXCEPTION 'Template revisions are consecutive' USING ERRCODE = '23514'; END IF;
        IF (NEW.origin IN ('create', 'derive')) <> (NEW.revision = 1) THEN
          RAISE EXCEPTION 'A template starts with its creation or derivation, and only then' USING ERRCODE = '23514';
        END IF;
        -- Unique slot identities and provenance in the structure (A1).
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.structure->'slots') s(slot)
              GROUP BY s.slot->>'slotId' HAVING count(*) > 1 OR s.slot->>'slotId' IS NULL)
            OR EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.structure->'slots') s(slot) WHERE s.slot ? 'source'
              GROUP BY s.slot->'source' HAVING count(*) > 1) THEN
          RAISE EXCEPTION 'A template structure repeats a slot identity or a provenance' USING ERRCODE = '23514';
        END IF;
        -- In the whole history of the template an identity keeps its type and
        -- provenance, and a page instance is the source of one identity only.
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.structure->'slots') n(slot)
            JOIN template_revisions r ON r.template_id = NEW.template_id
            CROSS JOIN LATERAL jsonb_array_elements(r.structure->'slots') o(slot)
            WHERE o.slot->>'slotId' = n.slot->>'slotId' AND (o.slot->>'type' IS DISTINCT FROM n.slot->>'type' OR o.slot->'source' IS DISTINCT FROM n.slot->'source')
              OR n.slot ? 'source' AND o.slot->'source' = n.slot->'source' AND o.slot->>'slotId' <> n.slot->>'slotId') THEN
          RAISE EXCEPTION 'A slot identity keeps its type and provenance; a page instance is the source of one slot per template' USING ERRCODE = '23514';
        END IF;
        fields := ARRAY[NEW.template_id::text, NEW.revision::text, NEW.author_id::text, NEW.origin, NEW.structure_hash, NEW.title, NEW.description];
      ELSIF TG_TABLE_NAME = 'template_events' THEN
        v_actor := NEW.actor_id;
        SELECT author_id, origin, structure INTO v_author, v_origin, v_structure FROM template_revisions WHERE template_id = NEW.template_id AND revision = NEW.revision;
        IF NEW.action IN ('approve', 'reject') AND v_author = NEW.actor_id THEN
          RAISE EXCEPTION 'The author cannot review their own template revision' USING ERRCODE = '23514';
        END IF;
        SELECT revision, state INTO v_current, v_state FROM template_resources WHERE template_id = NEW.template_id;
        SELECT action, actor_id INTO v_decision, v_decider FROM template_events WHERE template_id = NEW.template_id AND revision = NEW.revision
          AND action IN ('submit', 'approve', 'reject', 'return') ORDER BY id DESC LIMIT 1;
        IF NEW.action IN ('create', 'edit', 'restore', 'derive', 'promote') THEN
          IF v_origin IS DISTINCT FROM NEW.action OR v_author IS DISTINCT FROM NEW.actor_id
              OR NEW.revision <> (SELECT max(revision) FROM template_revisions WHERE template_id = NEW.template_id)
              OR NOT illapa_attested_template_revision(NEW.template_id, NEW.revision) THEN
            RAISE EXCEPTION 'A template edit is recorded with the revision its actor wrote in the same transaction' USING ERRCODE = '23514';
          END IF;
          IF NEW.action = 'derive' THEN
            -- The current free revision of a page of the named site, and only its local instances.
            v_page := NEW.detail->>'pageId'; v_version := NEW.detail->>'pageVersion';
            IF NOT EXISTS (SELECT 1 FROM editorial_resources e JOIN sites s ON s.id = e.site_id WHERE e.collection = 'pages'
                  AND e.document_id = v_page AND e.version_id = v_version AND s.site_id = NEW.detail->>'siteId')
                OR NOT EXISTS (SELECT 1 FROM _pages_v WHERE id::text = v_version AND parent_id::text = v_page AND version_template_id IS NULL)
                OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_structure->'slots') n(slot) WHERE n.slot ? 'source'
                  AND (n.slot->'source'->>'page' IS DISTINCT FROM v_page OR NOT EXISTS (
                    SELECT 1 FROM jsonb_array_elements(illapa_page_version_usage(v_version)->'instances') i(item)
                    WHERE i.item->>'instanceId' = n.slot->'source'->>'instance' AND i.item->>'slot' IS NULL AND i.item->>'blockType' = n.slot->>'type'))) THEN
              RAISE EXCEPTION 'A derivation names the current free revision of a page of its site and its local instances' USING ERRCODE = '23514';
            END IF;
          END IF;
        ELSIF NEW.action = 'submit' THEN
          IF v_current IS DISTINCT FROM NEW.revision OR v_state NOT IN ('draft', 'rejected') OR jsonb_array_length(v_structure->'slots') = 0 THEN
            RAISE EXCEPTION 'Only the current draft or rejected revision, with components, can be submitted' USING ERRCODE = '23514';
          END IF;
        ELSIF NEW.action IN ('approve', 'reject') THEN
          IF v_current IS DISTINCT FROM NEW.revision OR v_state IS DISTINCT FROM 'in-review' OR v_decision IS DISTINCT FROM 'submit' THEN
            RAISE EXCEPTION 'Only the submitted revision in review can be approved or rejected' USING ERRCODE = '23514';
          END IF;
          IF NEW.action = 'approve' AND EXISTS (SELECT 1 FROM illapa_template_pending_promotions(NEW.template_id, v_structure) p WHERE p.prepared_by = NEW.actor_id) THEN
            RAISE EXCEPTION 'Whoever prepared a promotion cannot approve it' USING ERRCODE = '23514';
          END IF;
        ELSIF NEW.action = 'return' THEN
          IF v_current IS DISTINCT FROM NEW.revision OR v_state NOT IN ('in-review', 'approved', 'rejected') THEN
            RAISE EXCEPTION 'Only the revision under review can return to draft' USING ERRCODE = '23514';
          END IF;
        ELSIF NEW.action = 'publish' THEN
          IF v_current IS DISTINCT FROM NEW.revision OR v_state = 'published'
              OR NEW.mode = 'approved' AND (v_state IS DISTINCT FROM 'approved' OR v_decision IS DISTINCT FROM 'approve')
              OR jsonb_typeof(NEW.detail->'version') IS DISTINCT FROM 'number' OR coalesce(NEW.detail->>'impact', '') !~ '^[0-9a-f]{64}$' THEN
            RAISE EXCEPTION 'Only the current revision, approved unless direct, is published, with its version and impact' USING ERRCODE = '23514';
          END IF;
        END IF;
        fields := ARRAY[NEW.template_id::text, NEW.revision::text, NEW.actor_id::text, NEW.action, NEW.mode, NEW.detail::text];
      ELSIF TG_TABLE_NAME = 'template_publications' THEN
        v_actor := NEW.publisher_id;
        SELECT coalesce(max(version), 0) + 1 INTO v_expected FROM template_publications WHERE template_id = NEW.template_id;
        IF NEW.version <> v_expected THEN RAISE EXCEPTION 'Template publications are consecutive' USING ERRCODE = '23514'; END IF;
        SELECT structure, structure_hash, author_id, title INTO v_structure, v_hash, v_author, v_title FROM template_revisions
          WHERE template_id = NEW.template_id AND revision = NEW.revision;
        IF v_hash IS DISTINCT FROM NEW.structure_hash OR v_structure IS DISTINCT FROM NEW.structure OR v_title IS DISTINCT FROM NEW.title THEN
          RAISE EXCEPTION 'A template publication is the exact stored revision' USING ERRCODE = '23514';
        END IF;
        IF NOT illapa_attested_template_publish(NEW.template_id, NEW.revision, NEW.publisher_id, NEW.mode, NEW.version, NEW.impact_hash) THEN
          RAISE EXCEPTION 'A template publication needs its attested publish decision (same publisher, mode, version and impact)' USING ERRCODE = '42501';
        END IF;
        IF NEW.mode = 'approved' THEN
          SELECT action, actor_id INTO v_decision, v_decider FROM template_events WHERE template_id = NEW.template_id AND revision = NEW.revision
            AND action IN ('submit', 'approve', 'reject', 'return') ORDER BY id DESC LIMIT 1;
          IF v_decision IS DISTINCT FROM 'approve' OR v_decider IS DISTINCT FROM NEW.approver_id OR v_decider = v_author
              OR NOT illapa_is_template_authority(v_decider) THEN
            RAISE EXCEPTION 'A current independent approval of this revision is required' USING ERRCODE = '23514';
          END IF;
        END IF;
        -- TER-47: a pending promotion is published only with an independent approval.
        IF EXISTS (SELECT 1 FROM illapa_template_pending_promotions(NEW.template_id, NEW.structure) p
            WHERE NEW.mode <> 'approved' OR p.prepared_by = NEW.approver_id) THEN
          RAISE EXCEPTION 'A publication that incorporates a promotion needs an independent approval' USING ERRCODE = '23514';
        END IF;
        fields := ARRAY[NEW.template_id::text, NEW.version::text, NEW.revision::text, NEW.structure_hash, NEW.title, NEW.publisher_id::text,
          NEW.approver_id::text, NEW.mode, NEW.impact_hash];
      ELSIF TG_TABLE_NAME = 'template_promotions' THEN
        v_actor := NEW.prepared_by;
        IF NOT EXISTS (SELECT 1 FROM template_revisions r CROSS JOIN LATERAL jsonb_array_elements(r.structure->'slots') s(slot)
            WHERE r.template_id = NEW.template_id AND r.revision = NEW.revision AND s.slot->>'slotId' = NEW.slot_id
            AND s.slot->'source'->>'page' = NEW.source_page AND s.slot->'source'->>'instance' = NEW.source_instance
            AND s.slot = NEW.slot) THEN
          RAISE EXCEPTION 'A promotion names a slot of its template revision' USING ERRCODE = '23514';
        END IF;
        IF NEW.revision <> (SELECT max(revision) FROM template_revisions WHERE template_id = NEW.template_id)
            OR (SELECT origin FROM template_revisions WHERE template_id = NEW.template_id AND revision = NEW.revision) IS DISTINCT FROM 'promote'
            OR NOT illapa_attested_template_revision(NEW.template_id, NEW.revision) THEN
          RAISE EXCEPTION 'A promotion is prepared with the template revision written in its transaction' USING ERRCODE = '23514';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM editorial_resources WHERE collection = 'pages' AND document_id = NEW.source_page AND site_id = NEW.source_site) THEN
          RAISE EXCEPTION 'A promotion names a page of its site' USING ERRCODE = '23514';
        END IF;
        -- The current revision of that page holds the instance, local, with the slot type.
        IF NOT EXISTS (SELECT 1 FROM editorial_resources WHERE collection = 'pages' AND document_id = NEW.source_page AND version_id = NEW.source_version)
            OR NOT EXISTS (SELECT 1 FROM _pages_v WHERE id::text = NEW.source_version AND parent_id::text = NEW.source_page)
            OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(illapa_page_version_usage(NEW.source_version)->'instances') i(item)
              WHERE i.item->>'instanceId' = NEW.source_instance AND i.item->>'slot' IS NULL AND i.item->>'blockType' = NEW.slot->>'type') THEN
          RAISE EXCEPTION 'A promotion names a local instance of the current revision of its page, with the slot type' USING ERRCODE = '23514';
        END IF;
        fields := ARRAY[NEW.template_id::text, NEW.slot_id, NEW.source_page, NEW.source_site::text, NEW.source_instance, NEW.source_version,
          NEW.revision::text, NEW.prepared_by::text];
      ELSE
        RAISE EXCEPTION 'No template attestation contract for %', TG_TABLE_NAME USING ERRCODE = '42501';
      END IF;
      IF NOT illapa_is_template_authority(v_actor) THEN
        RAISE EXCEPTION 'Current global template authority required' USING ERRCODE = '23514';
      END IF;
      PERFORM illapa_verify_attestation(TG_TABLE_NAME, fields);
      RETURN NEW;
    END
  $fn$;
  CREATE TRIGGER zz_illapa_template_attestation BEFORE INSERT ON template_revisions FOR EACH ROW EXECUTE FUNCTION illapa_template_evidence_guard();
  CREATE TRIGGER zz_illapa_template_attestation BEFORE INSERT ON template_events FOR EACH ROW EXECUTE FUNCTION illapa_template_evidence_guard();
  CREATE TRIGGER zz_illapa_template_attestation BEFORE INSERT ON template_publications FOR EACH ROW EXECUTE FUNCTION illapa_template_evidence_guard();

  -- The state pointer moves only with an attested decision of that revision,
  -- along the transitions of the command.
  CREATE FUNCTION illapa_template_resource_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE v_actions text[];
    BEGIN
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
      END IF;
      IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Template state is advanced, never removed' USING ERRCODE = '23514'; END IF;
      -- INSERT ... ON CONFLICT DO UPDATE of an existing row is decided by its UPDATE trigger.
      IF TG_OP = 'INSERT' AND EXISTS (SELECT 1 FROM template_resources WHERE template_id = NEW.template_id) THEN RETURN NEW; END IF;
      v_actions := CASE NEW.state WHEN 'draft' THEN ARRAY['create', 'edit', 'restore', 'derive', 'promote', 'return']
        WHEN 'in-review' THEN ARRAY['submit'] WHEN 'approved' THEN ARRAY['approve'] WHEN 'rejected' THEN ARRAY['reject']
        ELSE ARRAY['publish'] END;
      IF NOT illapa_attested_template_event(NEW.template_id, NEW.revision, v_actions) THEN
        RAISE EXCEPTION 'Template state changes only with an attested decision of that revision' USING ERRCODE = '42501';
      END IF;
      IF TG_OP = 'INSERT' AND (NEW.state <> 'draft' OR NEW.revision <> 1)
          OR TG_OP = 'UPDATE' AND NOT (
            NEW.state = 'draft' AND (NEW.revision > OLD.revision OR NEW.revision = OLD.revision AND OLD.state IN ('in-review', 'approved', 'rejected'))
            OR NEW.state = 'in-review' AND NEW.revision = OLD.revision AND OLD.state IN ('draft', 'rejected')
            OR NEW.state IN ('approved', 'rejected') AND NEW.revision = OLD.revision AND OLD.state = 'in-review'
            OR NEW.state = 'published' AND NEW.revision = OLD.revision AND OLD.state <> 'published') THEN
        RAISE EXCEPTION 'Template state transition not allowed' USING ERRCODE = '23514';
      END IF;
      IF NEW.author_id IS DISTINCT FROM (SELECT author_id FROM template_revisions WHERE template_id = NEW.template_id AND revision = NEW.revision) THEN
        RAISE EXCEPTION 'The template author is the author of its revision' USING ERRCODE = '23514';
      END IF;
      IF NEW.state = 'published' AND NOT EXISTS (SELECT 1 FROM template_publications WHERE template_id = NEW.template_id AND revision = NEW.revision) THEN
        RAISE EXCEPTION 'A published template state needs its publication' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END
  $fn$;
  CREATE TRIGGER zz_illapa_template_resource BEFORE INSERT OR UPDATE OR DELETE ON template_resources FOR EACH ROW EXECUTE FUNCTION illapa_template_resource_guard();

  -- The ledger is the composition of the page version attested in the same
  -- transaction: 'published' rows with the attested publication of that page,
  -- version and site, 'draft' rows with the attested revision of them. Template,
  -- site and usage are those of the native version; a page left without a row
  -- names a version without template. Checked at commit.
  CREATE FUNCTION illapa_template_link_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE v_template integer; v_site integer; v_parent text;
    BEGIN
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NULL; END IF;
      IF TG_OP <> 'INSERT' THEN
        IF NOT EXISTS (SELECT 1 FROM illapa_attested_page_versions(OLD.page_id, OLD.slot)) THEN
          RAISE EXCEPTION 'The template ledger changes only with an attested page revision or publication' USING ERRCODE = '42501';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM template_page_links WHERE page_id = OLD.page_id AND slot = OLD.slot)
            AND NOT EXISTS (SELECT 1 FROM illapa_attested_page_versions(OLD.page_id, OLD.slot) v(version_id)
              JOIN _pages_v p ON p.id::text = v.version_id WHERE p.parent_id::text = OLD.page_id AND p.version_template_id IS NULL) THEN
          RAISE EXCEPTION 'A page version linked to a template keeps its ledger row' USING ERRCODE = '23514';
        END IF;
      END IF;
      -- The row as it stands at commit (a later statement may have replaced it).
      IF TG_OP <> 'DELETE' AND EXISTS (SELECT 1 FROM template_page_links l WHERE l.page_id = NEW.page_id AND l.slot = NEW.slot
          AND l.version_id = NEW.version_id AND l.site_id = NEW.site_id AND l.template_id = NEW.template_id AND l.usage = NEW.usage) THEN
        IF NOT (NEW.slot = 'published' AND illapa_attested_publication('pages', NEW.page_id, NEW.version_id, NEW.site_id::text)
            OR NEW.slot = 'draft' AND illapa_attested_page_revision(NEW.page_id, NEW.version_id, NEW.site_id)) THEN
          RAISE EXCEPTION 'The template ledger changes only with an attested page revision or publication' USING ERRCODE = '42501';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM editorial_resources WHERE collection = 'pages' AND document_id = NEW.page_id AND site_id = NEW.site_id) THEN
          RAISE EXCEPTION 'The template ledger names the site of its page' USING ERRCODE = '23514';
        END IF;
        SELECT version_template_id, version_site_id, parent_id::text INTO v_template, v_site, v_parent FROM _pages_v WHERE id::text = NEW.version_id;
        IF v_parent IS DISTINCT FROM NEW.page_id OR v_site IS DISTINCT FROM NEW.site_id OR v_template IS DISTINCT FROM NEW.template_id
            OR NEW.usage IS DISTINCT FROM illapa_page_version_usage(NEW.version_id) THEN
          RAISE EXCEPTION 'The template ledger is the composition of its attested page version' USING ERRCODE = '23514';
        END IF;
      END IF;
      RETURN NULL;
    END
  $fn$;
  CREATE CONSTRAINT TRIGGER illapa_template_link_guard AFTER INSERT OR UPDATE OR DELETE ON template_page_links DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION illapa_template_link_guard();

  -- Grants for the new tables, then append-only evidence for the runtime role.
  SELECT illapa_apply_privileges();
  DO $grants$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN
      REVOKE UPDATE, DELETE ON template_revisions, template_events, template_publications FROM illapa_app;
      REVOKE DELETE ON template_resources FROM illapa_app;
      EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM illapa_app', pg_get_serial_sequence('template_events', 'id'));
    END IF;
  END $grants$;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  DROP TABLE template_page_links, template_publications, template_events, template_resources, template_revisions;
  DROP TRIGGER illapa_template_undeletable ON templates;
  DROP FUNCTION illapa_template_link_guard(), illapa_template_resource_guard(), illapa_template_evidence_guard(),
    illapa_attested_page_versions(text, text), illapa_attested_page_revision(text, text, integer), illapa_attested_template_revision(integer, integer),
    illapa_attested_template_publish(integer, integer, integer, text, integer, text), illapa_attested_template_event(integer, integer, text[]),
    illapa_page_version_usage(text), illapa_is_template_authority(integer), illapa_template_undeletable();
  ALTER TABLE editorial_revisions DROP COLUMN fingerprint_algorithm;
  ALTER TABLE "pages" DROP CONSTRAINT "pages_template_id_templates_id_fk";
  ALTER TABLE "_pages_v" DROP CONSTRAINT "_pages_v_version_template_id_templates_id_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_templates_fk";
  DROP INDEX "pages_template_idx";
  DROP INDEX "_pages_v_version_version_template_idx";
  DROP INDEX "payload_locked_documents_rels_templates_id_idx";
  ALTER TABLE "pages" DROP COLUMN "template_id";
  ALTER TABLE "_pages_v" DROP COLUMN "version_template_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "templates_id";
  ALTER TABLE "pages_blocks_heading" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_heading" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_heading" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_heading" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_heading" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_rich_text" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_rich_text" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_rich_text" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_rich_text" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_rich_text" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_faq" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_faq" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_faq" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_faq" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_faq" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_governed_image" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_governed_image" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_governed_image" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_governed_image" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_governed_image" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_video" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_video" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_video" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_video" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_video" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_gallery" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_gallery" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_gallery" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_gallery" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_gallery" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_list" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_list" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_list" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_list" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_list" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_links" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_links" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_links" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_links" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_links" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_itinerary" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_itinerary" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_itinerary" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_itinerary" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_itinerary" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_table" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_table" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_table" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_table" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_table" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_cta" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_cta" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_cta" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_cta" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_cta" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_selection" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_selection" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_selection" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_selection" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_selection" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_hero" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_hero" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_hero" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_hero" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_hero" DROP COLUMN "hidden";
  ALTER TABLE "pages_blocks_prose" DROP COLUMN "instance_id";
  ALTER TABLE "pages_blocks_prose" DROP COLUMN "slot";
  ALTER TABLE "pages_blocks_prose" DROP COLUMN "placement";
  ALTER TABLE "pages_blocks_prose" DROP COLUMN "anchor";
  ALTER TABLE "pages_blocks_prose" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_heading" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_heading" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_heading" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_heading" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_heading" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_rich_text" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_rich_text" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_rich_text" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_rich_text" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_rich_text" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_faq" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_faq" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_faq" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_faq" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_faq" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_governed_image" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_governed_image" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_governed_image" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_governed_image" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_governed_image" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_video" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_video" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_video" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_video" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_video" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_gallery" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_gallery" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_gallery" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_gallery" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_gallery" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_list" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_list" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_list" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_list" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_list" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_links" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_links" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_links" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_links" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_links" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_itinerary" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_itinerary" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_itinerary" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_itinerary" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_itinerary" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_table" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_table" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_table" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_table" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_table" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_cta" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_cta" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_cta" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_cta" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_cta" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_selection" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_selection" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_selection" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_selection" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_selection" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_hero" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_hero" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_hero" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_hero" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_hero" DROP COLUMN "hidden";
  ALTER TABLE "_pages_v_blocks_prose" DROP COLUMN "instance_id";
  ALTER TABLE "_pages_v_blocks_prose" DROP COLUMN "slot";
  ALTER TABLE "_pages_v_blocks_prose" DROP COLUMN "placement";
  ALTER TABLE "_pages_v_blocks_prose" DROP COLUMN "anchor";
  ALTER TABLE "_pages_v_blocks_prose" DROP COLUMN "hidden";
  DROP TABLE "templates_slots";
  DROP TABLE "templates";
  DROP TYPE "public"."enum_templates_slots_type";
  DROP TYPE "public"."enum_templates_mode";`)
}
