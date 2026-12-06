#!/usr/bin/env bash
# TER-34 (P2-1): migrate:down of 20261202_120000_identity_attestation and then of
# 20261127_100001_db_authority must revert their functions and privileges together
# and leave the runtime role operational; up must restore enforcement on the same
# data. Runs only on a new disposable clone inside the ephemeral CI PostgreSQL
# service, with CI-only role passwords.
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
# Payload reverts a whole batch. Revert dependents first, without taking down unrelated schema.
migrations=(20261205_110200_ter45_user_authority 20261205_110100_ter44_capability_publication 20261205_110000_ter45_roles
  20261202_120000_identity_attestation 20261127_100001_db_authority)
for index in "${!migrations[@]}"; do
  q "UPDATE payload_migrations SET batch = batch + ${#migrations[@]} - $index WHERE name = '${migrations[index]}'"
done
down() { disposable cms exec payload migrate:down; }
for migration in "${migrations[@]:0:3}"; do
  down
  test "$(q "SELECT count(*) FROM payload_migrations WHERE name = '$migration'")" = 0
done
down
test "$(q "SELECT count(*) FROM payload_migrations WHERE name = '20261202_120000_identity_attestation'")" = 0
test "$(q "SELECT to_regprocedure('public.illapa_identity_guard()') IS NULL AND to_regprocedure('public.illapa_apply_privileges()') IS NOT NULL")" = t
test "$(q "SELECT count(*) FROM pg_trigger WHERE tgname = 'zz_illapa_identity_attestation'")" = 0
down
test "$(q "SELECT count(*) FROM payload_migrations WHERE name = '20261127_100001_db_authority'")" = 0
test "$(q "SELECT to_regprocedure('public.illapa_apply_privileges()') IS NULL AND to_regnamespace('illapa_vault') IS NULL")" = t
test "$(q "SELECT has_table_privilege('illapa_app', 'membership_events', 'INSERT') AND has_sequence_privilege('illapa_app', 'editorial_events_id_seq', 'USAGE')")" = t

# Exercise the schema that actually exists at this point, before the runtime
# application regained its dependency on the new role and attestation columns.
pg psql -U illapa_app -d "$clone" -v ON_ERROR_STOP=1 -q -c \
  "INSERT INTO users (email, role) VALUES ('authority-legacy@example.test', 'administrator')"
DATABASE_URL="$owner" cms migrate
DATABASE_URL="$owner" cms attestation:key
test "$(q "SELECT has_table_privilege('illapa_app', 'membership_events', 'INSERT')")" = f
AUTHORITY_PHASE=up DATABASE_URL="$app" NODE_ENV=production cms exec payload run test/authority-down.integration.ts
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
