/** TER-37/38/42 · ADR-007 §2.3–2.4: page profiles, profile data, policies by
 * profile and category configuration.
 *
 * Additive. Existing rows, versions, approvals, evidence and routes are not
 * rewritten: the new columns are NULL in every stored version and the digest
 * ignores them while absent (editorial/fingerprint.ts), so every approved
 * revision keeps verifying.
 *
 * PostgreSQL mirrors the application rules (profiles/*, editorial/policy.ts):
 * - a declarative profile names a definition of the page's own site (composite
 *   FK) and only a declarative page names one; profile data is a JSON object
 *   of bounded size;
 * - the published tour product identity is unique per site, as it was for Tours
 *   (20261207_010100_profile_identity: it uses an enum value added here);
 * - the policy scope is site × collection × profile: `illapa_current_policy`
 *   (the latest revision for the profile, else for the collection) decides in
 *   the submission trigger and in the application; revisions are consecutive
 *   per scope.
 *
 * The two trigger functions are patched in place (pg_get_functiondef + exact
 * replacement, asserted to match once) instead of being redefined from a copy,
 * so concurrent authority changes to the rest of their bodies are preserved.
 */
import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

type DB = MigrateUpArgs['db']

const builtinProfiles = ['generic', 'home', 'institutional', 'commercial-hub', 'library', 'tour', 'destination', 'experience', 'article', 'category-landing']
const previousDirectProfiles = ['generic', 'home', 'institutional', 'commercial-hub', 'library']
const profileKeyCheck = `^(${builtinProfiles.join('|')}|declarative:[a-z][a-z0-9]*(-[a-z0-9]+)*)$`

/** Whitespace-tolerant literal pattern of a SQL fragment. */
function fragment(text: string): RegExp {
  return new RegExp(text.trim().split(/\s+/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'g')
}

/** Rewrites one function definition, requiring each fragment to occur exactly once. */
export async function patchFunction(db: DB, signature: string, replacements: readonly (readonly [string, string])[]) {
  const { rows: [row] } = await db.execute<{ definition: string }>(sql`SELECT pg_get_functiondef(${signature}::regprocedure) AS definition`)
  if (!row) throw new Error(`Function ${signature} not found`)
  let definition = row.definition
  for (const [from, to] of replacements) {
    const matches = definition.match(fragment(from))
    if (matches?.length !== 1) throw new Error(`Function ${signature}: expected one occurrence of a patched fragment, found ${matches?.length ?? 0}`)
    definition = definition.replace(fragment(from), () => to)
  }
  await db.execute(sql.raw(definition))
}

const submitPolicyOld = `IF NEW.policy_id IS DISTINCT FROM (SELECT p.id FROM editorial_policies p WHERE p.site_key = v_site_key
            AND p.model::text = NEW.collection ORDER BY p.revision DESC LIMIT 1) THEN`
const submitPolicyNew = `IF NEW.policy_id IS DISTINCT FROM illapa_current_policy(v_site_key, NEW.collection,
            CASE WHEN NEW.collection = 'pages' THEN illapa_page_profile(NEW.document_id, NEW.version_id) END) THEN`
const directProfileOld = `SELECT version_page_kind::text INTO profile FROM _pages_v`
const directProfileNew = `SELECT illapa_page_profile(NEW.document_id, NEW.version_id) INTO profile FROM _pages_v`
const revisionScopeOld = `WHERE site_key = NEW.site_key AND model = NEW.model) THEN`
const revisionScopeNew = `WHERE site_key = NEW.site_key AND model = NEW.model AND profile IS NOT DISTINCT FROM NEW.profile) THEN`

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TYPE "public"."enum_categories_default_profile" AS ENUM('generic', 'home', 'institutional', 'commercial-hub', 'library', 'tour', 'destination', 'experience', 'article', 'category-landing');
  CREATE TYPE "public"."enum__categories_v_version_default_profile" AS ENUM('generic', 'home', 'institutional', 'commercial-hub', 'library', 'tour', 'destination', 'experience', 'article', 'category-landing');
  ALTER TYPE "public"."enum_pages_page_kind" ADD VALUE 'tour';
  ALTER TYPE "public"."enum_pages_page_kind" ADD VALUE 'destination';
  ALTER TYPE "public"."enum_pages_page_kind" ADD VALUE 'experience';
  ALTER TYPE "public"."enum_pages_page_kind" ADD VALUE 'article';
  ALTER TYPE "public"."enum_pages_page_kind" ADD VALUE 'category-landing';
  ALTER TYPE "public"."enum_pages_page_kind" ADD VALUE 'declarative';
  ALTER TYPE "public"."enum__pages_v_version_page_kind" ADD VALUE 'tour';
  ALTER TYPE "public"."enum__pages_v_version_page_kind" ADD VALUE 'destination';
  ALTER TYPE "public"."enum__pages_v_version_page_kind" ADD VALUE 'experience';
  ALTER TYPE "public"."enum__pages_v_version_page_kind" ADD VALUE 'article';
  ALTER TYPE "public"."enum__pages_v_version_page_kind" ADD VALUE 'category-landing';
  ALTER TYPE "public"."enum__pages_v_version_page_kind" ADD VALUE 'declarative';
  DROP INDEX "siteKey_model_revision_idx";
  ALTER TABLE "editorial_policies" ADD COLUMN "profile" varchar;
  ALTER TABLE "pages" ADD COLUMN "profile_definition_id" integer;
  ALTER TABLE "pages" ADD COLUMN "profile_version" numeric;
  ALTER TABLE "pages" ADD COLUMN "profile_data" jsonb;
  ALTER TABLE "_pages_v" ADD COLUMN "version_profile_definition_id" integer;
  ALTER TABLE "_pages_v" ADD COLUMN "version_profile_version" numeric;
  ALTER TABLE "_pages_v" ADD COLUMN "version_profile_data" jsonb;
  ALTER TABLE "categories" ADD COLUMN "default_profile" "enum_categories_default_profile";
  ALTER TABLE "categories" ADD COLUMN "landing_page_id" integer;
  ALTER TABLE "categories" ADD COLUMN "seo_title" varchar;
  ALTER TABLE "categories" ADD COLUMN "seo_description" varchar;
  ALTER TABLE "_categories_v" ADD COLUMN "version_default_profile" "enum__categories_v_version_default_profile";
  ALTER TABLE "_categories_v" ADD COLUMN "version_landing_page_id" integer;
  ALTER TABLE "_categories_v" ADD COLUMN "version_seo_title" varchar;
  ALTER TABLE "_categories_v" ADD COLUMN "version_seo_description" varchar;
  ALTER TABLE "pages" ADD CONSTRAINT "pages_profile_definition_id_declarative_definitions_id_fk" FOREIGN KEY ("profile_definition_id") REFERENCES "public"."declarative_definitions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v" ADD CONSTRAINT "_pages_v_version_profile_definition_id_declarative_definitions_id_fk" FOREIGN KEY ("version_profile_definition_id") REFERENCES "public"."declarative_definitions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "categories" ADD CONSTRAINT "categories_landing_page_id_pages_id_fk" FOREIGN KEY ("landing_page_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_categories_v" ADD CONSTRAINT "_categories_v_version_landing_page_id_pages_id_fk" FOREIGN KEY ("version_landing_page_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "pages_profile_definition_idx" ON "pages" USING btree ("profile_definition_id");
  CREATE INDEX "_pages_v_version_version_profile_definition_idx" ON "_pages_v" USING btree ("version_profile_definition_id");
  CREATE INDEX "categories_landing_page_idx" ON "categories" USING btree ("landing_page_id");
  CREATE INDEX "_categories_v_version_version_landing_page_idx" ON "_categories_v" USING btree ("version_landing_page_id");
  `)
  // Shape and same-site invariants of profile data (new enum values are compared as text in this transaction).
  await db.execute(sql.raw(`
  ALTER TABLE pages ADD CONSTRAINT pages_profile_definition_same_site_fk
    FOREIGN KEY (profile_definition_id, site_id) REFERENCES declarative_definitions (id, site_id) ON DELETE RESTRICT;
  ALTER TABLE _pages_v ADD CONSTRAINT _pages_v_profile_definition_same_site_fk
    FOREIGN KEY (version_profile_definition_id, version_site_id) REFERENCES declarative_definitions (id, site_id) ON DELETE RESTRICT;
  ALTER TABLE pages ADD CONSTRAINT pages_profile_shape_check CHECK (
    (page_kind::text = 'declarative') = (profile_definition_id IS NOT NULL)
    AND (profile_data IS NULL OR jsonb_typeof(profile_data) = 'object' AND octet_length(profile_data::text) <= 300000)
    AND (profile_version IS NULL OR profile_version >= 1 AND trunc(profile_version) = profile_version));
  ALTER TABLE _pages_v ADD CONSTRAINT _pages_v_profile_shape_check CHECK (
    (version_page_kind::text = 'declarative') = (version_profile_definition_id IS NOT NULL)
    AND (version_profile_data IS NULL OR jsonb_typeof(version_profile_data) = 'object' AND octet_length(version_profile_data::text) <= 300000)
    AND (version_profile_version IS NULL OR version_profile_version >= 1 AND trunc(version_profile_version) = version_profile_version));

  CREATE UNIQUE INDEX editorial_policies_scope_revision_uidx ON editorial_policies (site_key, model, (COALESCE(profile, '')), revision);
  ALTER TABLE editorial_policies ADD CONSTRAINT editorial_policies_profile_check CHECK (
    profile IS NULL OR model::text = 'pages' AND length(profile) <= 61 AND profile ~ '${profileKeyCheck}');
  ALTER TABLE editorial_policies DROP CONSTRAINT editorial_policy_direct_profiles_check;
  ALTER TABLE editorial_policies ADD CONSTRAINT editorial_policy_direct_profiles_check CHECK (
    jsonb_typeof(direct_profiles) = 'array'
    AND direct_profiles <@ '${JSON.stringify([...builtinProfiles, 'declarative'])}'::jsonb
    AND (NOT allow_direct AND direct_profiles = '[]'::jsonb OR model::text = 'pages'));

  -- Profile key of one page revision: the built-in profile, or declarative:<definition key>.
  CREATE FUNCTION illapa_page_profile(p_document text, p_version text) RETURNS text LANGUAGE sql STABLE AS $fn$
    SELECT CASE WHEN v.version_page_kind::text = 'declarative' THEN 'declarative:' || d.key ELSE v.version_page_kind::text END
    FROM _pages_v v LEFT JOIN declarative_definitions d ON d.id = v.version_profile_definition_id AND d.site_id = v.version_site_id
    WHERE v.id::text = p_version AND v.parent_id::text = p_document
  $fn$;

  -- ADR-006/007 policy scope: the latest revision for the profile, else the latest for the collection.
  CREATE FUNCTION illapa_current_policy(p_site_key text, p_collection text, p_profile text) RETURNS integer LANGUAGE sql STABLE AS $fn$
    SELECT p.id FROM editorial_policies p WHERE p.site_key = p_site_key AND p.model::text = p_collection
      AND (p.profile IS NULL OR p.profile = p_profile)
    ORDER BY (p.profile IS NULL), p.revision DESC LIMIT 1
  $fn$;

  -- Same signature; the effective policy now follows the profile scope. A declarative
  -- profile is admitted by its own key or by 'declarative' (every declarative profile).
  CREATE OR REPLACE FUNCTION illapa_direct_policy(site integer, collection text, profile text) RETURNS integer LANGUAGE sql STABLE AS $fn$
    SELECT CASE WHEN p.allow_direct AND NOT p.review_only AND $3 IS NOT NULL
      AND (p.direct_profiles = '[]'::jsonb OR p.direct_profiles ? $3 OR p.direct_profiles ? split_part($3, ':', 1)) THEN p.id END
    FROM editorial_policies p
    WHERE p.id = illapa_current_policy((SELECT s.site_id FROM sites s WHERE s.id = $1), $2, $3)
  $fn$;

  ALTER FUNCTION illapa_apply_privileges() RENAME TO illapa_apply_base_privileges_ter37;
  CREATE FUNCTION illapa_apply_privileges() RETURNS void LANGUAGE plpgsql AS $fn$
    BEGIN
      PERFORM illapa_apply_base_privileges_ter37();
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'illapa_app') THEN RETURN; END IF;
      GRANT EXECUTE ON FUNCTION illapa_page_profile(text, text), illapa_current_policy(text, text, text) TO illapa_app;
    END
  $fn$;
  `))
  await patchFunction(db, 'illapa_editorial_event_authority()', [[submitPolicyOld, submitPolicyNew], [directProfileOld, directProfileNew]])
  await patchFunction(db, 'illapa_governance_authority()', [[revisionScopeOld, revisionScopeNew]])
  await db.execute(sql`SELECT illapa_apply_privileges()`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql.raw(`
    DO $fn$ BEGIN
      IF EXISTS (SELECT 1 FROM _pages_v WHERE version_page_kind::text NOT IN (${previousDirectProfiles.map(kind => `'${kind}'`).join(', ')})
          OR version_profile_data IS NOT NULL OR version_profile_definition_id IS NOT NULL)
        OR EXISTS (SELECT 1 FROM editorial_policies WHERE profile IS NOT NULL)
        OR EXISTS (SELECT 1 FROM _categories_v WHERE version_default_profile IS NOT NULL OR version_landing_page_id IS NOT NULL
          OR version_seo_title IS NOT NULL OR version_seo_description IS NOT NULL) THEN
        RAISE EXCEPTION 'Profiles, profile policies or category configuration exist: use a pre-migration backup';
      END IF;
    END $fn$;
  `))
  await patchFunction(db, 'illapa_editorial_event_authority()', [[submitPolicyNew, submitPolicyOld], [directProfileNew, directProfileOld]])
  await patchFunction(db, 'illapa_governance_authority()', [[revisionScopeNew, revisionScopeOld]])
  await db.execute(sql.raw(`
    DROP FUNCTION illapa_apply_privileges();
    ALTER FUNCTION illapa_apply_base_privileges_ter37() RENAME TO illapa_apply_privileges;
    CREATE OR REPLACE FUNCTION illapa_direct_policy(site integer, collection text, profile text) RETURNS integer
    LANGUAGE sql STABLE AS $fn$
      SELECT CASE WHEN p.allow_direct AND NOT p.review_only AND $3 IS NOT NULL
        AND (p.direct_profiles = '[]'::jsonb OR p.direct_profiles ? $3) THEN p.id END
      FROM editorial_policies p JOIN sites s ON s.site_id = p.site_key
      WHERE s.id = $1 AND p.model::text = $2 ORDER BY p.revision DESC LIMIT 1
    $fn$;
    DROP FUNCTION illapa_current_policy(text, text, text), illapa_page_profile(text, text);
    ALTER TABLE editorial_policies DROP CONSTRAINT editorial_policy_direct_profiles_check;
    ALTER TABLE editorial_policies ADD CONSTRAINT editorial_policy_direct_profiles_check CHECK (
      jsonb_typeof(direct_profiles) = 'array'
      AND direct_profiles <@ '${JSON.stringify(previousDirectProfiles)}'::jsonb
      AND (NOT allow_direct AND direct_profiles = '[]'::jsonb OR model::text = 'pages'));
    ALTER TABLE editorial_policies DROP CONSTRAINT editorial_policies_profile_check;
    DROP INDEX editorial_policies_scope_revision_uidx;
    ALTER TABLE pages DROP CONSTRAINT pages_profile_shape_check, DROP CONSTRAINT pages_profile_definition_same_site_fk;
    ALTER TABLE _pages_v DROP CONSTRAINT _pages_v_profile_shape_check, DROP CONSTRAINT _pages_v_profile_definition_same_site_fk;
  `))
  await db.execute(sql`
  ALTER TABLE "pages" DROP CONSTRAINT "pages_profile_definition_id_declarative_definitions_id_fk";
  ALTER TABLE "_pages_v" DROP CONSTRAINT "_pages_v_version_profile_definition_id_declarative_definitions_id_fk";
  ALTER TABLE "categories" DROP CONSTRAINT "categories_landing_page_id_pages_id_fk";
  ALTER TABLE "_categories_v" DROP CONSTRAINT "_categories_v_version_landing_page_id_pages_id_fk";
  ALTER TABLE "pages" ALTER COLUMN "page_kind" SET DATA TYPE text;
  ALTER TABLE "pages" ALTER COLUMN "page_kind" SET DEFAULT 'generic'::text;
  DROP TYPE "public"."enum_pages_page_kind";
  CREATE TYPE "public"."enum_pages_page_kind" AS ENUM('generic', 'home', 'institutional', 'commercial-hub', 'library');
  ALTER TABLE "pages" ALTER COLUMN "page_kind" SET DEFAULT 'generic'::"public"."enum_pages_page_kind";
  ALTER TABLE "pages" ALTER COLUMN "page_kind" SET DATA TYPE "public"."enum_pages_page_kind" USING "page_kind"::"public"."enum_pages_page_kind";
  ALTER TABLE "_pages_v" ALTER COLUMN "version_page_kind" SET DATA TYPE text;
  ALTER TABLE "_pages_v" ALTER COLUMN "version_page_kind" SET DEFAULT 'generic'::text;
  DROP TYPE "public"."enum__pages_v_version_page_kind";
  CREATE TYPE "public"."enum__pages_v_version_page_kind" AS ENUM('generic', 'home', 'institutional', 'commercial-hub', 'library');
  ALTER TABLE "_pages_v" ALTER COLUMN "version_page_kind" SET DEFAULT 'generic'::"public"."enum__pages_v_version_page_kind";
  ALTER TABLE "_pages_v" ALTER COLUMN "version_page_kind" SET DATA TYPE "public"."enum__pages_v_version_page_kind" USING "version_page_kind"::"public"."enum__pages_v_version_page_kind";
  DROP INDEX "pages_profile_definition_idx";
  DROP INDEX "_pages_v_version_version_profile_definition_idx";
  DROP INDEX "categories_landing_page_idx";
  DROP INDEX "_categories_v_version_version_landing_page_idx";
  CREATE UNIQUE INDEX "siteKey_model_revision_idx" ON "editorial_policies" USING btree ("site_key","model","revision");
  ALTER TABLE "editorial_policies" DROP COLUMN "profile";
  ALTER TABLE "pages" DROP COLUMN "profile_definition_id";
  ALTER TABLE "pages" DROP COLUMN "profile_version";
  ALTER TABLE "pages" DROP COLUMN "profile_data";
  ALTER TABLE "_pages_v" DROP COLUMN "version_profile_definition_id";
  ALTER TABLE "_pages_v" DROP COLUMN "version_profile_version";
  ALTER TABLE "_pages_v" DROP COLUMN "version_profile_data";
  ALTER TABLE "categories" DROP COLUMN "default_profile";
  ALTER TABLE "categories" DROP COLUMN "landing_page_id";
  ALTER TABLE "categories" DROP COLUMN "seo_title";
  ALTER TABLE "categories" DROP COLUMN "seo_description";
  ALTER TABLE "_categories_v" DROP COLUMN "version_default_profile";
  ALTER TABLE "_categories_v" DROP COLUMN "version_landing_page_id";
  ALTER TABLE "_categories_v" DROP COLUMN "version_seo_title";
  ALTER TABLE "_categories_v" DROP COLUMN "version_seo_description";
  DROP TYPE "public"."enum_categories_default_profile";
  DROP TYPE "public"."enum__categories_v_version_default_profile";
  SELECT illapa_apply_privileges();`)
}
