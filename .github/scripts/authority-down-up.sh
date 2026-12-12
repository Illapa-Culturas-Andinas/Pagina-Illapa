#!/usr/bin/env bash
# Rehearse the authority migrations on a new disposable clone. Exercise
# account and membership inserts and their audit as illapa_app on the legacy
# schema, then verify their conversion and attested workflows after the up.
set -euo pipefail
: "${POSTGRES_SERVICE_ID:?CI postgres service container required}"
: "${ILLAPA_DB_OWNER_PASSWORD:?}" "${ILLAPA_DB_APP_PASSWORD:?}" "${ILLAPA_DB_READONLY_PASSWORD:?}"
: "${ILLAPA_ATTESTATION_KEY_ID:?}" "${ILLAPA_ATTESTATION_KEY:?}"
test "${CI:-}" = true
pg() { docker exec "$POSTGRES_SERVICE_ID" "$@"; }
port="${PG_HOST_PORT:-5432}"
clone="illapa_disposable_$(openssl rand -hex 16)"
pg createdb -U illapa "$clone"
trap 'pg dropdb -U illapa --if-exists --force "$clone" >/dev/null 2>&1 || true' EXIT
docker exec -i -e ILLAPA_DB_OWNER_PASSWORD -e ILLAPA_DB_APP_PASSWORD -e ILLAPA_DB_READONLY_PASSWORD "$POSTGRES_SERVICE_ID" \
  psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -q -f - < infrastructure/database/roles.sql
owner="postgresql://illapa_owner:${ILLAPA_DB_OWNER_PASSWORD}@127.0.0.1:${port}/${clone}"
app="postgresql://illapa_app:${ILLAPA_DB_APP_PASSWORD}@127.0.0.1:${port}/${clone}"
cms() { pnpm --filter @illapa/cms "$@"; }
q() { pg psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -Atc "$1"; }

DATABASE_URL="$owner" cms migrate
DATABASE_URL="$owner" cms attestation:key
oid="$(q 'SELECT oid FROM pg_database WHERE datname = current_database()')"
q "COMMENT ON DATABASE \"$clone\" IS '{\"purpose\":\"illapa-disposable\",\"databaseOid\":$oid,\"expiresAt\":$(date -u -d '+1 hour' +%s)}'"
disposable() { ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE="$clone" DATABASE_URL="$owner" "$@"; }
disposable cms test:authorization-migration
# Payload reverts a batch in descending migration-name order. Place the
# dependent migrations together and keep each older authority stage separate.
dependents=(20261212_032439_page_restorations 20261211_175103_site_frontend_base_path 20261210_010000_site_frontend_url
  20261206_020000_ter45_separation_of_duties 20261206_010000_mvp_template_capabilities
  20261206_002754_ter40_site_config 20261205_233000_ter47_promotions 20261205_232030_ter46_templates
  20261205_110200_ter45_user_authority 20261205_110100_ter44_capability_publication 20261205_110000_ter45_roles)
for migration in "${dependents[@]}"; do
  q "UPDATE payload_migrations SET batch = batch + 3 WHERE name = '$migration'"
done
q "UPDATE payload_migrations SET batch = batch + 2 WHERE name = '20261202_120000_identity_attestation'"
q "UPDATE payload_migrations SET batch = batch + 1 WHERE name = '20261127_100001_db_authority'"
down() { disposable cms exec payload migrate:down; }
down
for migration in "${dependents[@]}"; do
  test "$(q "SELECT count(*) FROM payload_migrations WHERE name = '$migration'")" = 0
done
# HU-00: the site frontend URL (column, origin check, audit trigger and function) is reverted with them.
frontend_url() { q "SELECT (SELECT count(*) FROM information_schema.columns WHERE table_name = 'sites' AND column_name = 'frontend_url')
  + (SELECT count(*) FROM pg_trigger WHERE tgname = 'illapa_site_frontend_url_audit')
  + (SELECT count(*) FROM pg_constraint WHERE conname = 'illapa_site_frontend_url_origin')
  + (to_regprocedure('public.illapa_site_frontend_url_audit()') IS NOT NULL)::integer"; }
test "$(frontend_url)" = 0
# HU-01: the frontend base path (column, check and the audit function that also records it) is reverted too.
frontend_base_path() { q "SELECT (SELECT count(*) FROM information_schema.columns WHERE table_name = 'sites' AND column_name = 'frontend_base_path')
  + (SELECT count(*) FROM pg_constraint WHERE conname = 'illapa_site_frontend_base_path')
  + (SELECT count(*) FROM pg_proc WHERE proname = 'illapa_site_frontend_url_audit' AND prosrc LIKE '%frontend_base_path%')"; }
test "$(frontend_base_path)" = 0
# HU-07: the restoration evidence (table, source trigger and its function) is reverted too.
restorations() { q "SELECT (to_regclass('public.editorial_restorations') IS NOT NULL)::integer
  + (to_regprocedure('public.illapa_restoration_source()') IS NOT NULL)::integer
  + (SELECT count(*) FROM pg_trigger WHERE tgname IN ('illapa_restoration_source', 'immutable_editorial_restorations'))"; }
test "$(restorations)" = 0
down
test "$(q "SELECT count(*) FROM payload_migrations WHERE name = '20261202_120000_identity_attestation'")" = 0
test "$(q "SELECT to_regprocedure('public.illapa_identity_guard()') IS NULL AND to_regprocedure('public.illapa_apply_privileges()') IS NOT NULL")" = t
test "$(q "SELECT count(*) FROM pg_trigger WHERE tgname = 'zz_illapa_identity_attestation'")" = 0
down
test "$(q "SELECT count(*) FROM payload_migrations WHERE name = '20261127_100001_db_authority'")" = 0
test "$(q "SELECT to_regprocedure('public.illapa_apply_privileges()') IS NULL AND to_regnamespace('illapa_vault') IS NULL")" = t
test "$(q "SELECT has_table_privilege('illapa_app', 'membership_events', 'INSERT') AND has_sequence_privilege('illapa_app', 'editorial_events_id_seq', 'USAGE')")" = t

# The current CMS depends on columns introduced by the migrated schema.
# Exercise the older interface directly, including its caller-owned audit.
pg psql -U illapa_app -d "$clone" -v ON_ERROR_STOP=1 -q -c "
  INSERT INTO users (email, role) VALUES ('authority-legacy@example.test', 'administrator'),
    ('authority-legacy-editor@example.test', 'member');
  INSERT INTO sites (site_id, name, primary_locale, status)
    VALUES ('authority-legacy', 'Legacy authority', 'es', 'active');
  SELECT set_config('illapa.actor', id::text, true) FROM users WHERE email = 'authority-legacy@example.test';
  INSERT INTO site_memberships (user_id, site_id, role, created_at, updated_at)
    SELECT u.id, s.id, 'editor', now(), now() FROM users u CROSS JOIN sites s
    WHERE u.email = 'authority-legacy-editor@example.test' AND s.site_id = 'authority-legacy'"
legacy_audit() {
  pg psql -U illapa_app -d "$clone" -v ON_ERROR_STOP=1 -Atc \
    "SELECT id, actor_id, user_id, site_id, operation, role, occurred_at FROM membership_events ORDER BY id"
}
legacy_event="$(legacy_audit)"
test -n "$legacy_event"
DATABASE_URL="$owner" cms migrate
DATABASE_URL="$owner" cms attestation:key
test "$(q "SELECT has_table_privilege('illapa_app', 'membership_events', 'INSERT')")" = f
test "$(frontend_url)" = 4
test "$(frontend_base_path)" = 3
test "$(restorations)" = 4
test "$(q "SELECT has_table_privilege('illapa_app', 'editorial_restorations', 'INSERT') AND has_table_privilege('illapa_readonly', 'editorial_restorations', 'SELECT')
  AND NOT has_table_privilege('illapa_readonly', 'editorial_restorations', 'INSERT') AND NOT has_table_privilege('illapa_app', 'editorial_restorations', 'TRUNCATE')")" = t
test "$(q "SELECT NOT has_function_privilege('illapa_app', 'illapa_site_frontend_url_audit()', 'EXECUTE')")" = t
test "$(legacy_audit)" = "$legacy_event"
test "$(q "SELECT NOT has_function_privilege('illapa_app', 'illapa_global_capabilities_before_separation(integer)', 'EXECUTE')
  AND NOT has_function_privilege('illapa_app', 'illapa_site_capabilities_before_separation(integer, integer)', 'EXECUTE')")" = t
AUTHORITY_PHASE=up DATABASE_URL="$app" NODE_ENV=production cms exec payload run test/authority-down.integration.ts
# HU-00, HU-01: after the up, the frontend URL and base path are attested, audited and immutable for the runtime role.
DATABASE_URL="$app" NODE_ENV=production cms test:site-frontend
# Rotation through the real CLI: the retired id must end up retired, and only it.
retired() { q "SELECT retired_at IS NOT NULL FROM illapa_vault.attestation_keys WHERE key_id = '$1'"; }
ILLAPA_ATTESTATION_KEY_ID=rotated-out ILLAPA_ATTESTATION_KEY="$(openssl rand -hex 32)" DATABASE_URL="$owner" cms attestation:key
test "$(retired rotated-out)" = f
# Without the signing pair the command cannot know what it must protect.
if (unset ILLAPA_ATTESTATION_KEY_ID ILLAPA_ATTESTATION_KEY
    ILLAPA_ATTESTATION_RETIRE_KEY_ID=rotated-out DATABASE_URL="$owner" cms attestation:key); then
  echo 'Retiring without the current signing pair must fail'; exit 1
fi
test "$(retired rotated-out)" = f
ILLAPA_ATTESTATION_RETIRE_KEY_ID=rotated-out DATABASE_URL="$owner" cms attestation:key
test "$(retired rotated-out)" = t
if ILLAPA_ATTESTATION_RETIRE_KEY_ID=rotated-out DATABASE_URL="$owner" cms attestation:key; then
  echo 'Retiring an inactive key must fail'; exit 1
fi
if ILLAPA_ATTESTATION_RETIRE_KEY_ID="$ILLAPA_ATTESTATION_KEY_ID" DATABASE_URL="$owner" cms attestation:key; then
  echo 'The signing key must not be retired'; exit 1
fi
test "$(retired "$ILLAPA_ATTESTATION_KEY_ID")" = f
echo 'TER-34/45/44: authority migration down/up with the runtime role and key retirement passed'
