#!/usr/bin/env bash
# TER-46/47 linked templates through the real workflows, the public v2 read and
# PostgreSQL, on a new disposable clone in the ephemeral CI PostgreSQL service.
# Migrations and the key as the schema owner; seeds and suites as illapa_app.
set -euo pipefail
: "${POSTGRES_SERVICE_ID:?CI postgres service container required}"
: "${ILLAPA_DB_OWNER_PASSWORD:?}" "${ILLAPA_DB_APP_PASSWORD:?}" "${ILLAPA_DB_READONLY_PASSWORD:?}"
: "${ILLAPA_ATTESTATION_KEY_ID:?}" "${ILLAPA_ATTESTATION_KEY:?}" "${ILLAPA_E2E_PASSWORD:?}"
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
DATABASE_URL="$owner" cms db:preflight
DATABASE_URL="$owner" cms migrate
DATABASE_URL="$owner" cms attestation:key
export DATABASE_URL="$app" NODE_ENV=production
cms exec payload run test/unified-e2e-setup.ts
cms exec payload run test/ter46-e2e-setup.ts
cms exec payload run test/templates.integration.ts
cms exec payload run test/template-reactivation.integration.ts
cms exec payload run test/component-governance.integration.ts
oid="$(pg psql -U illapa -d "$clone" -Atc 'SELECT oid FROM pg_database WHERE datname=current_database()')"
pg psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -c "COMMENT ON DATABASE \"$clone\" IS '{\"purpose\":\"illapa-disposable\",\"databaseOid\":$oid,\"expiresAt\":$(date -u -d '+1 hour' +%s)}'"
DATABASE_URL="$owner" NODE_ENV=test ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE="$clone" \
  cms exec payload run test/content-rollback-guard.integration.ts
DATABASE_URL="$owner" NODE_ENV=test ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE="$clone" \
  cms exec payload run test/composition-usage-migration.integration.ts
DATABASE_URL="$owner" NODE_ENV=test ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE="$clone" \
  cms exec payload run test/component-governance-migration.integration.ts
echo 'TER-46/47: templates integration and reactivation suites passed as illapa_app'
