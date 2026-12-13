#!/usr/bin/env bash
# TER-37/38/42: profiles and populated cutover/recovery under separated roles.
set -euo pipefail
: "${POSTGRES_SERVICE_ID:?ephemeral CI PostgreSQL service required}"
: "${ILLAPA_DB_OWNER_PASSWORD:?}" "${ILLAPA_DB_APP_PASSWORD:?}" "${ILLAPA_DB_READONLY_PASSWORD:?}"
: "${ILLAPA_ATTESTATION_KEY_ID:?}" "${ILLAPA_ATTESTATION_KEY:?}"
test "${CI:-}" = true
pg() { docker exec "$POSTGRES_SERVICE_ID" "$@"; }
port="${PG_HOST_PORT:-5432}"
clone="illapa_disposable_$(openssl rand -hex 16)"
export RETIREMENT_STATE="${RUNNER_TEMP:-/tmp}/illapa-profile-retirement-${clone}.json"
pg createdb -U illapa "$clone"
trap 'rm -f -- "$RETIREMENT_STATE"; pg dropdb -U illapa --if-exists --force "$clone" >/dev/null 2>&1 || true' EXIT
docker exec -i -e ILLAPA_DB_OWNER_PASSWORD -e ILLAPA_DB_APP_PASSWORD -e ILLAPA_DB_READONLY_PASSWORD "$POSTGRES_SERVICE_ID" \
  psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -q -f - < infrastructure/database/roles.sql
pg psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -q -c \
  "SELECT format('COMMENT ON DATABASE %I IS %L', current_database(), json_build_object('purpose','illapa-disposable','databaseOid',(SELECT oid::integer FROM pg_database WHERE datname=current_database()),'expiresAt',floor(extract(epoch from now()))+7200)::text)" \
  -t -A | docker exec -i "$POSTGRES_SERVICE_ID" psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -q
owner="postgresql://illapa_owner:${ILLAPA_DB_OWNER_PASSWORD}@127.0.0.1:${port}/${clone}"
app="postgresql://illapa_app:${ILLAPA_DB_APP_PASSWORD}@127.0.0.1:${port}/${clone}"
cms() { pnpm --filter @illapa/cms "$@"; }
DATABASE_URL="$owner" cms migrate
DATABASE_URL="$owner" cms attestation:key
export ILLAPA_DISPOSABLE_DATABASE="$clone" ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only
# Down is permitted solely with the inspected expiring database/OID marker.
export NODE_ENV=development
export LEGACY_STATE="${RUNNER_TEMP:-/tmp}/illapa-legacy-${clone}.json"
for phase in seed schema apply runtime rollback final copied-publish copied-rollback; do
  role="$app"
  case "$phase" in schema|apply|rollback|copied-rollback) role="$owner" ;; esac
  DATABASE_URL="$role" LEGACY_PHASE="$phase" cms test:legacy-migration
done
DATABASE_URL="$app" CMS_TEST_OWNER_DATABASE_URL="$owner" cms test:profiles
DATABASE_URL="$app" cms exec payload run test/editorial-listing.integration.ts
# HU-07 (RF-22): restore a published version as a new draft; evidence, denials and a tampered fingerprint.
DATABASE_URL="$app" CMS_TEST_OWNER_DATABASE_URL="$owner" cms exec payload run test/page-restore.integration.ts
# HU-04 (RF-12): draft preview by signed token; uniform 404, authorization re-checked on every read.
DATABASE_URL="$app" cms exec payload run test/preview.integration.ts
DATABASE_URL="$app" CMS_TEST_OWNER_DATABASE_URL="$owner" RETIREMENT_PHASE=seed \
  PAYLOAD_CONFIG_PATH=test/pre-retirement.config.ts cms exec payload run test/category-profile-retirement.integration.ts
DATABASE_URL="$app" CMS_TEST_OWNER_DATABASE_URL="$owner" RETIREMENT_PHASE=verify \
  cms exec payload run test/category-profile-retirement.integration.ts
echo 'TER-37/38/42: profiles, populated migration, interruption, recovery and rollback passed'
