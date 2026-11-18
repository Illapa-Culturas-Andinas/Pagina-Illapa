#!/usr/bin/env bash
set -euo pipefail
: "${POSTGRES_SERVICE_ID:?ephemeral PostgreSQL container required}"
test "${CI:-}" = true
test "${DATABASE_URL##*/}" = illapa_editorial_test
pg() { docker exec "$POSTGRES_SERVICE_ID" "$@"; }
snapshot() {
  pg pg_dump -U illapa -d "$1" --data-only --inserts --no-owner --no-privileges |
    sed '/^\\restrict /d; /^\\unrestrict /d' | sha256sum | cut -d' ' -f1
}
before="$(snapshot illapa_editorial_test)"
pg pg_dump -U illapa -d illapa_editorial_test -Fc -f /tmp/ter9.dump
pg createdb -U illapa illapa_editorial_recovered
pg pg_restore -U illapa -d illapa_editorial_recovered --exit-on-error --no-owner --no-privileges /tmp/ter9.dump
test "$(snapshot illapa_editorial_recovered)" = "$before"
test "$(pg psql -U illapa -d illapa_editorial_recovered -Atc "SELECT count(*) > 0 FROM editorial_events WHERE action='publish'")" = t
# Restored evidence must retain its write protection, not only its rows.
if pg psql -U illapa -d illapa_editorial_recovered -v ON_ERROR_STOP=1 -c 'UPDATE editorial_events SET actor_id=0'; then
  echo 'ERROR: restored audit was mutable'; exit 1
fi
test "$(snapshot illapa_editorial_recovered)" = "$before"
test "$(snapshot illapa_editorial_test)" = "$before"
echo 'TER-9: full native versions, membership and editorial audit backup/restore verified'
