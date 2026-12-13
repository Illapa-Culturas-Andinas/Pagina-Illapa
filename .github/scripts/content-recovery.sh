#!/usr/bin/env bash
set -euo pipefail
: "${POSTGRES_SERVICE_ID:?ephemeral PostgreSQL container required}"
test "${CI:-}" = true
test "${DATABASE_URL##*/}" = illapa_ter10_test
pg() { docker exec "$POSTGRES_SERVICE_ID" "$@"; }
# Restores run as the schema owner; reapply the authoritative role matrix.
provision_roles() {
  docker exec -i -e ILLAPA_DB_OWNER_PASSWORD -e ILLAPA_DB_APP_PASSWORD -e ILLAPA_DB_READONLY_PASSWORD "$POSTGRES_SERVICE_ID" \
    psql -U illapa -d "$1" -v ON_ERROR_STOP=1 -q -f - < infrastructure/database/roles.sql
}
restore_roles() {
  provision_roles "$1"
  DATABASE_URL="${DATABASE_URL%/*}/$1" pnpm --filter @illapa/cms attestation:key
}
source .github/scripts/database-data-hash.sh
snapshot() { database_data_hash "$1"; }
base_url="${DATABASE_URL%/*}"
before="$(snapshot illapa_ter10_test)"
pg pg_dump -U illapa -d illapa_ter10_test -Fc -f /tmp/ter10.dump
clone="illapa_disposable_$(openssl rand -hex 16)"
pg createdb -U illapa -O illapa_owner "$clone"
pg pg_restore -U illapa --role=illapa_owner -d "$clone" --exit-on-error --no-owner --no-privileges /tmp/ter10.dump
restore_roles "$clone"
test "$(snapshot "$clone")" = "$before"
clone_oid="$(pg psql -U illapa -d "$clone" -Atc 'SELECT oid FROM pg_database WHERE datname=current_database()')"
expires_at="$(date -u -d '+1 hour' +%s)"
pg psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -c "COMMENT ON DATABASE \"$clone\" IS '{\"purpose\":\"illapa-disposable\",\"databaseOid\":$clone_oid,\"expiresAt\":$expires_at}';"
DATABASE_URL="$base_url/$clone" ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE="$clone" pnpm --filter @illapa/cms exec payload run test/policy-migration.integration.ts
DATABASE_URL="$base_url/$clone" ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE="$clone" pnpm --filter @illapa/cms exec payload run test/content-rollback-guard.integration.ts
test "$(snapshot "$clone")" = "$before"
DATABASE_URL="$base_url/$clone" ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE="$clone" pnpm --filter @illapa/cms test:route-migration
DATABASE_URL="$base_url/$clone" ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE="$clone" pnpm --filter @illapa/cms test:taxonomy-migration
# The clone still has other historical terms. The read-only adoption command
# must report them as a gate instead of silently changing approved versions.
set +e
adoption_output="$(DATABASE_URL="$base_url/$clone" pnpm --filter @illapa/cms taxonomy:adoption:preflight 2>&1)"
adoption_status=$?
set -e
printf '%s\n' "$adoption_output"
# pnpm may propagate the child status 2 (Linux) or wrap it as 1 (Windows).
# Require the explicit data-gate marker as well, never an arbitrary failure.
case "$adoption_status" in 1|2) ;; *) exit 1 ;; esac
printf '%s\n' "$adoption_output" | grep -q 'TAXONOMY_ADOPTION_REQUIRED'
# The populated clone deliberately refuses data loss. Full DDL reversal uses a
# separate, empty, attested clone; historical populated down/up is also covered
# by the templates/profiles jobs with their compatible pre-migration fixtures.
schema_clone="illapa_disposable_$(openssl rand -hex 16)"
pg createdb -U illapa -O illapa_owner "$schema_clone"
provision_roles "$schema_clone"
schema_oid="$(pg psql -U illapa -d "$schema_clone" -Atc 'SELECT oid FROM pg_database WHERE datname=current_database()')"
pg psql -U illapa -d "$schema_clone" -v ON_ERROR_STOP=1 -c "COMMENT ON DATABASE \"$schema_clone\" IS '{\"purpose\":\"illapa-disposable\",\"databaseOid\":$schema_oid,\"expiresAt\":$expires_at}';"
DATABASE_URL="$base_url/$schema_clone" pnpm --filter @illapa/cms migrate
DATABASE_URL="$base_url/$schema_clone" pnpm --filter @illapa/cms attestation:key
populated_clone="$clone"
clone="$schema_clone"
while test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regclass('public.payload_migrations') IS NOT NULL")" = t; do
  remaining="$(pg psql -U illapa -d "$clone" -Atc 'SELECT count(*) FROM payload_migrations')"
  test "$remaining" -gt 0 || break
  DATABASE_URL="$base_url/$clone" ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE="$clone" pnpm --filter @illapa/cms exec payload migrate:down
done
test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regclass('public.route_claims') IS NULL")" = t
test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regclass('public.declarative_definitions') IS NULL")" = t
test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regclass('public.declarative_events') IS NULL")" = t
test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regprocedure('public.illapa_declarative_actor()') IS NULL")" = t
test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regclass('public.declarative_exposures') IS NULL")" = t
test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regprocedure('public.illapa_declarative_exposure_insert()') IS NULL")" = t
DATABASE_URL="$base_url/$clone" pnpm --filter @illapa/cms migrate
test "$(pg psql -U illapa -d "$clone" -Atc 'SELECT count(*) FROM route_claims')" = 0
test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regclass('public.declarative_definitions') IS NOT NULL")" = t
test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regclass('public.declarative_events') IS NOT NULL")" = t
test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regclass('public.declarative_exposures') IS NOT NULL")" = t
pg dropdb -U illapa --force "$schema_clone"
clone="$populated_clone"
pg createdb -U illapa -O illapa_owner illapa_ter10_recovered
pg pg_restore -U illapa --role=illapa_owner -d illapa_ter10_recovered --exit-on-error --no-owner --no-privileges /tmp/ter10.dump
restore_roles illapa_ter10_recovered
test "$(snapshot illapa_ter10_recovered)" = "$before"
test "$(pg psql -U illapa -d illapa_ter10_recovered -Atc 'SELECT count(*) > 0 FROM route_events')" = t
if pg psql -U illapa -d illapa_ter10_recovered -v ON_ERROR_STOP=1 -c 'UPDATE route_events SET actor_id=0'; then
  echo 'ERROR: restored route evidence was mutable'; exit 1
fi
docker exec -i "$POSTGRES_SERVICE_ID" psql -U illapa -d illapa_ter10_recovered -v ON_ERROR_STOP=1 < apps/cms/test/route-evidence-restored.sql
test "$(snapshot illapa_ter10_recovered)" = "$before"
test "$(snapshot illapa_ter10_test)" = "$before"
echo 'TER-10: populated snapshots, routes and audit recovered; unsafe populated downgrade refused; neutral full down/up passed'
