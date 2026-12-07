#!/usr/bin/env bash
set -euo pipefail
: "${POSTGRES_SERVICE_ID:?ephemeral PostgreSQL container required}"
test "${CI:-}" = true
test "${DATABASE_URL##*/}" = illapa_editorial_test
pg() { docker exec "$POSTGRES_SERVICE_ID" "$@"; }
# Restores run as the schema owner; reapply the authoritative role matrix.
restore_roles() {
  docker exec -i -e ILLAPA_DB_OWNER_PASSWORD -e ILLAPA_DB_APP_PASSWORD -e ILLAPA_DB_READONLY_PASSWORD "$POSTGRES_SERVICE_ID" \
    psql -U illapa -d "$1" -v ON_ERROR_STOP=1 -q -f - < infrastructure/database/roles.sql
  DATABASE_URL="${DATABASE_URL%/*}/$1" pnpm --filter @illapa/cms attestation:key
}
source .github/scripts/database-data-hash.sh
snapshot() { database_data_hash "$1"; }
before="$(snapshot illapa_editorial_test)"
pg pg_dump -U illapa -d illapa_editorial_test -Fc -f /tmp/ter9.dump
pg createdb -U illapa -O illapa_owner illapa_editorial_recovered
pg pg_restore -U illapa --role=illapa_owner -d illapa_editorial_recovered --exit-on-error --no-owner --no-privileges /tmp/ter9.dump
restore_roles illapa_editorial_recovered
test "$(snapshot illapa_editorial_recovered)" = "$before"
test "$(pg psql -U illapa -d illapa_editorial_recovered -Atc "SELECT count(*) > 0 FROM editorial_events WHERE action='publish'")" = t
# Restored evidence must retain its write protection, not only its rows.
if pg psql -U illapa -d illapa_editorial_recovered -v ON_ERROR_STOP=1 -c 'UPDATE editorial_events SET actor_id=0'; then
  echo 'ERROR: restored audit was mutable'; exit 1
fi
test "$(snapshot illapa_editorial_recovered)" = "$before"
test "$(snapshot illapa_editorial_test)" = "$before"
echo 'TER-9: full native versions, membership and editorial audit backup/restore verified'
