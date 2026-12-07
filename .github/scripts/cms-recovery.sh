#!/usr/bin/env bash
set -euo pipefail

# Only the ephemeral CI service is accepted. Never point this at external data.
: "${POSTGRES_SERVICE_ID:?CI postgres service container required}"
test "${CI:-}" = true
test "${DATABASE_URL##*/}" = illapa_cms
pg() { docker exec "$POSTGRES_SERVICE_ID" "$@"; }
# Restores run as the schema owner; reapply the authoritative role matrix.
restore_roles() {
  docker exec -i -e ILLAPA_DB_OWNER_PASSWORD -e ILLAPA_DB_APP_PASSWORD -e ILLAPA_DB_READONLY_PASSWORD "$POSTGRES_SERVICE_ID" \
    psql -U illapa -d "$1" -v ON_ERROR_STOP=1 -q -f - < infrastructure/database/roles.sql
  DATABASE_URL="${DATABASE_URL%/*}/$1" pnpm --filter @illapa/cms attestation:key
}
base_url="${DATABASE_URL%/*}"
source .github/scripts/database-data-hash.sh
snapshot() { database_data_hash "$1"; }

pg pg_dump -U illapa -d illapa_cms -Fc -f /tmp/ter8-before.dump
before="$(snapshot illapa_cms)"
# A simple flag must not authorize down on the source, even with its exact name.
if ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE=illapa_cms pnpm --filter @illapa/cms exec payload migrate:down; then
  echo 'ERROR: down was allowed on the non-disposable source'; exit 1
fi
test "$(snapshot illapa_cms)" = "$before"
clone="illapa_disposable_$(openssl rand -hex 16)"
pg createdb -U illapa -O illapa_owner "$clone"
pg pg_restore -U illapa --role=illapa_owner -d "$clone" --exit-on-error --no-owner --no-privileges /tmp/ter8-before.dump
restore_roles "$clone"
test "$(snapshot "$clone")" = "$before"
export DATABASE_URL="$base_url/$clone"
pnpm --filter @illapa/cms db:preflight
if pnpm --filter @illapa/cms exec payload migrate:down; then
  echo 'ERROR: down was allowed without disposable opt-in'; exit 1
fi
test "$(snapshot "$clone")" = "$before"
export ILLAPA_DISPOSABLE_DATABASE="$clone"
if ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only pnpm --filter @illapa/cms exec payload migrate:down; then
  echo 'ERROR: down was allowed on an unmarked database'; exit 1
fi
test "$(snapshot "$clone")" = "$before"
# Out-of-band attestation belongs to this actual database OID and expires.
clone_oid="$(pg psql -U illapa -d "$clone" -Atc 'SELECT oid FROM pg_database WHERE datname=current_database()')"
expires_at="$(date -u -d '+1 hour' +%s)"
pg psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -c "COMMENT ON DATABASE \"$clone\" IS '{\"purpose\":\"illapa-disposable\",\"databaseOid\":$clone_oid,\"expiresAt\":$expires_at}';"
if NODE_ENV=production ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only pnpm --filter @illapa/cms exec payload migrate:down; then
  echo 'ERROR: down was allowed with NODE_ENV=production'; exit 1
fi
# Payload reverts a whole batch. Fresh installs have both migrations in one
# batch; upgraded installations can have two. Stop when bookkeeping is gone.
while test "$(pg psql -U illapa -d "$clone" -Atc "SELECT to_regclass('public.payload_migrations') IS NOT NULL")" = t; do
  remaining="$(pg psql -U illapa -d "$clone" -Atc 'SELECT count(*) FROM payload_migrations')"
  test "$remaining" -gt 0 || break
  ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only pnpm --filter @illapa/cms exec payload migrate:down
done
test "$(pg psql -U illapa -d "$clone" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name='users'")" = 0
pnpm --filter @illapa/cms migrate
test "$(pg psql -U illapa -d "$clone" -Atc 'SELECT count(*) FROM users')" = 0

# Recovery uses a new empty database; the source and down/up clone are retained.
pg createdb -U illapa -O illapa_owner illapa_recovered
pg pg_restore -U illapa --role=illapa_owner -d illapa_recovered --exit-on-error --no-owner --no-privileges /tmp/ter8-before.dump
restore_roles illapa_recovered
test "$(snapshot illapa_recovered)" = "$before"
DATABASE_URL="$base_url/illapa_recovered" pnpm --filter @illapa/cms db:preflight
test "$(pg psql -U illapa -d illapa_recovered -Atc "SELECT count(*) FROM users WHERE role='administrator'")" = 1
test "$(pg psql -U illapa -d illapa_recovered -Atc "SELECT market FROM sites WHERE site_id='illapa-en'")" = global

# An untracked pre-existing schema must survive both checks untouched.
pg createdb -U illapa -O illapa_owner illapa_untracked
pg psql -U illapa -d illapa_untracked -v ON_ERROR_STOP=1 -c "CREATE TABLE legacy_keep (id integer PRIMARY KEY, value text); INSERT INTO legacy_keep VALUES (1, 'preserve-me');"
export DATABASE_URL="$base_url/illapa_untracked"
if pnpm --filter @illapa/cms db:preflight; then
  echo 'ERROR: preflight accepted an untracked schema'; exit 1
fi
if pnpm --filter @illapa/cms migrate; then
  echo 'ERROR: migration accepted an untracked schema'; exit 1
fi
test "$(pg psql -U illapa -d illapa_untracked -Atc 'SELECT value FROM legacy_keep WHERE id=1')" = preserve-me
test "$(snapshot illapa_cms)" = "$before"
echo 'TER-8: non-destructive preflight, down guard, disposable down/up and full backup recovery passed'
