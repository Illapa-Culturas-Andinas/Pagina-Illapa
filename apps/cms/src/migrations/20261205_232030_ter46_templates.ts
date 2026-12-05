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
  -- the slot data and locals it holds: input of the publication impact.
  CREATE TABLE template_page_links (
    collection text NOT NULL DEFAULT 'pages' CHECK (collection = 'pages'),
    page_id text NOT NULL,
    slot text NOT NULL CHECK (slot IN ('draft', 'published')),
    site_id integer NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
    template_id integer NOT NULL REFERENCES templates(id) ON DELETE RESTRICT,
    usage jsonb NOT NULL CHECK (jsonb_typeof(usage) = 'object'),
    PRIMARY KEY (page_id, slot),
    FOREIGN KEY (collection, page_id) REFERENCES editorial_resources(collection, document_id) ON DELETE RESTRICT
  );
  CREATE INDEX template_page_links_template ON template_page_links (template_id, slot);
  CREATE INDEX template_page_links_site ON template_page_links (site_id, slot);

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

  -- An attested template decision of this revision in the current transaction.
  CREATE FUNCTION illapa_attested_template_event(p_template integer, p_revision integer, p_actions text[]) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
    SELECT EXISTS (SELECT 1 FROM illapa_attestations a WHERE a.tx = pg_current_xact_id()
      AND a.instance = (SELECT nonce FROM illapa_vault.instance) AND a.kind = 'template_events'
      AND a.fields[1] = p_template::text AND a.fields[2] = p_revision::text AND a.fields[4] = ANY (p_actions))
  $fn$;
  -- An attested revision of this page in the current transaction (draft ledger rows).
  CREATE FUNCTION illapa_attested_page_revision(p_page text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $fn$
    SELECT EXISTS (SELECT 1 FROM illapa_attestations a WHERE a.tx = pg_current_xact_id()
      AND a.instance = (SELECT nonce FROM illapa_vault.instance) AND a.kind = 'editorial_revisions'
      AND a.fields[1] = 'pages' AND a.fields[2] = p_page)
  $fn$;

  -- Fields per row; src/editorial/composition/attestation.ts signs the same list.
  -- Runtime sessions need: a current global template authority as actor, the
  -- rules below, and the application attestation of the row. Schema owner
  -- sessions (migrations, restores) are outside the trust boundary.
  CREATE FUNCTION illapa_template_evidence_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE fields text[]; v_actor integer; v_expected integer; v_author integer; v_hash text; v_structure jsonb;
      v_decision text; v_decider integer;
    BEGIN
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NEW; END IF;
      IF TG_TABLE_NAME = 'template_revisions' THEN
        v_actor := NEW.author_id;
        SELECT coalesce(max(revision), 0) + 1 INTO v_expected FROM template_revisions WHERE template_id = NEW.template_id;
        IF NEW.revision <> v_expected THEN RAISE EXCEPTION 'Template revisions are consecutive' USING ERRCODE = '23514'; END IF;
        fields := ARRAY[NEW.template_id::text, NEW.revision::text, NEW.author_id::text, NEW.origin, NEW.structure_hash];
      ELSIF TG_TABLE_NAME = 'template_events' THEN
        v_actor := NEW.actor_id;
        SELECT author_id INTO v_author FROM template_revisions WHERE template_id = NEW.template_id AND revision = NEW.revision;
        IF NEW.action IN ('approve', 'reject') AND v_author = NEW.actor_id THEN
          RAISE EXCEPTION 'The author cannot review their own template revision' USING ERRCODE = '23514';
        END IF;
        fields := ARRAY[NEW.template_id::text, NEW.revision::text, NEW.actor_id::text, NEW.action, NEW.mode];
      ELSIF TG_TABLE_NAME = 'template_publications' THEN
        v_actor := NEW.publisher_id;
        SELECT coalesce(max(version), 0) + 1 INTO v_expected FROM template_publications WHERE template_id = NEW.template_id;
        IF NEW.version <> v_expected THEN RAISE EXCEPTION 'Template publications are consecutive' USING ERRCODE = '23514'; END IF;
        SELECT structure, structure_hash, author_id INTO v_structure, v_hash, v_author FROM template_revisions
          WHERE template_id = NEW.template_id AND revision = NEW.revision;
        IF v_hash IS DISTINCT FROM NEW.structure_hash OR v_structure IS DISTINCT FROM NEW.structure THEN
          RAISE EXCEPTION 'A template publication is the exact stored revision' USING ERRCODE = '23514';
        END IF;
        IF NOT illapa_attested_template_event(NEW.template_id, NEW.revision, ARRAY['publish']) THEN
          RAISE EXCEPTION 'A template publication needs its attested publish decision' USING ERRCODE = '42501';
        END IF;
        IF NEW.mode = 'approved' THEN
          SELECT action, actor_id INTO v_decision, v_decider FROM template_events WHERE template_id = NEW.template_id AND revision = NEW.revision
            AND action IN ('submit', 'approve', 'reject', 'return') ORDER BY id DESC LIMIT 1;
          IF v_decision IS DISTINCT FROM 'approve' OR v_decider IS DISTINCT FROM NEW.approver_id OR v_decider = v_author
              OR NOT illapa_is_template_authority(v_decider) THEN
            RAISE EXCEPTION 'A current independent approval of this revision is required' USING ERRCODE = '23514';
          END IF;
        END IF;
        fields := ARRAY[NEW.template_id::text, NEW.version::text, NEW.revision::text, NEW.structure_hash, NEW.publisher_id::text,
          NEW.approver_id::text, NEW.mode, NEW.impact_hash];
      ELSIF TG_TABLE_NAME = 'template_promotions' THEN
        v_actor := NEW.prepared_by;
        IF NOT EXISTS (SELECT 1 FROM template_revisions r CROSS JOIN LATERAL jsonb_array_elements(r.structure->'slots') s(slot)
            WHERE r.template_id = NEW.template_id AND r.revision = NEW.revision AND s.slot->>'slotId' = NEW.slot_id
            AND s.slot->'source'->>'page' = NEW.source_page AND s.slot->'source'->>'instance' = NEW.source_instance
            AND s.slot = NEW.slot) THEN
          RAISE EXCEPTION 'A promotion names a slot of its template revision' USING ERRCODE = '23514';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM editorial_resources WHERE collection = 'pages' AND document_id = NEW.source_page AND site_id = NEW.source_site) THEN
          RAISE EXCEPTION 'A promotion names a page of its site' USING ERRCODE = '23514';
        END IF;
        fields := ARRAY[NEW.template_id::text, NEW.slot_id, NEW.source_page, NEW.source_site::text, NEW.source_instance, NEW.prepared_by::text];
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

  -- The state pointer moves only with an attested decision of that revision.
  CREATE FUNCTION illapa_template_resource_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    DECLARE v_actions text[];
    BEGIN
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
      END IF;
      IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Template state is advanced, never removed' USING ERRCODE = '23514'; END IF;
      v_actions := CASE NEW.state WHEN 'draft' THEN ARRAY['create', 'edit', 'restore', 'derive', 'promote', 'return']
        WHEN 'in-review' THEN ARRAY['submit'] WHEN 'approved' THEN ARRAY['approve'] WHEN 'rejected' THEN ARRAY['reject']
        ELSE ARRAY['publish'] END;
      IF NOT illapa_attested_template_event(NEW.template_id, NEW.revision, v_actions) THEN
        RAISE EXCEPTION 'Template state changes only with an attested decision of that revision' USING ERRCODE = '42501';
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

  -- The ledger follows the page revision written in the same transaction:
  -- 'published' rows only with the attested publication of that page, 'draft'
  -- rows only with an attested revision of it. Checked at commit.
  CREATE FUNCTION illapa_template_link_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $fn$
    BEGIN
      IF pg_has_role(session_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN RETURN NULL; END IF;
      IF TG_OP <> 'INSERT' AND NOT (OLD.slot = 'published' AND illapa_attested_publication('pages', OLD.page_id, NULL, NULL)
          OR OLD.slot = 'draft' AND illapa_attested_page_revision(OLD.page_id))
        OR TG_OP <> 'DELETE' AND NOT (NEW.slot = 'published' AND illapa_attested_publication('pages', NEW.page_id, NULL, NULL)
          OR NEW.slot = 'draft' AND illapa_attested_page_revision(NEW.page_id)) THEN
        RAISE EXCEPTION 'The template ledger changes only with an attested page revision or publication' USING ERRCODE = '42501';
      END IF;
      IF TG_OP <> 'DELETE' AND NOT EXISTS (SELECT 1 FROM editorial_resources WHERE collection = 'pages' AND document_id = NEW.page_id AND site_id = NEW.site_id) THEN
        RAISE EXCEPTION 'The template ledger names the site of its page' USING ERRCODE = '23514';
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
    illapa_attested_page_revision(text), illapa_attested_template_event(integer, integer, text[]), illapa_is_template_authority(integer),
    illapa_template_undeletable();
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
