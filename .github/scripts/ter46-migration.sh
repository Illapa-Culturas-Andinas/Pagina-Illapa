#!/usr/bin/env bash
# TER-46/47 migrations on a database populated BEFORE them, then the down/up
# rehearsal of TER-46/47 and every migration registered after them (R2-5).
#   1. A new disposable clone in the ephemeral CI PostgreSQL service.
#   2. The pre-TER-46 base commit (exported with git archive, no worktree) migrates
#      it, installs the key and publishes free pages through the real workflow as
#      illapa_app (test/ter46-legacy-seed.ts of this checkout), recording their
#      approved fingerprints and public v1/v2 output.
#   3. This checkout migrates it, TER46_PHASE=read verifies it as illapa_app and
#      TER46_PHASE=rehearsal (schema owner, OID-bound disposable marker) reverts
#      and re-applies the chain inside a rolled-back transaction.
# CI-only role passwords; nothing outside the clone and a temporary directory.
set -euo pipefail
: "${POSTGRES_SERVICE_ID:?CI postgres service container required}"
: "${ILLAPA_DB_OWNER_PASSWORD:?}" "${ILLAPA_DB_APP_PASSWORD:?}" "${ILLAPA_DB_READONLY_PASSWORD:?}"
: "${ILLAPA_ATTESTATION_KEY_ID:?}" "${ILLAPA_ATTESTATION_KEY:?}" "${ILLAPA_E2E_PASSWORD:?}"
test "${CI:-}" = true
base="${TER46_BASE_COMMIT:-d850b29}"
if ! git cat-file -e "${base}^{commit}" 2>/dev/null; then
  echo "TER-46 base commit $base is not in this checkout (actions/checkout needs fetch-depth: 0)" >&2
  exit 1
fi
pg() { docker exec "$POSTGRES_SERVICE_ID" "$@"; }
port="${PG_HOST_PORT:-5432}"
clone="illapa_disposable_$(openssl rand -hex 16)"
work="$(mktemp -d)"
pg createdb -U illapa "$clone"
trap 'pg dropdb -U illapa --if-exists --force "$clone" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
docker exec -i -e ILLAPA_DB_OWNER_PASSWORD -e ILLAPA_DB_APP_PASSWORD -e ILLAPA_DB_READONLY_PASSWORD "$POSTGRES_SERVICE_ID" \
  psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -q -f - < infrastructure/database/roles.sql
owner="postgresql://illapa_owner:${ILLAPA_DB_OWNER_PASSWORD}@127.0.0.1:${port}/${clone}"
app="postgresql://illapa_app:${ILLAPA_DB_APP_PASSWORD}@127.0.0.1:${port}/${clone}"
q() { pg psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -Atc "$1"; }

# 2. Base: schema, key, accounts and published free pages (synthetic).
git archive "$base" | tar -x -C "$work"
cp apps/cms/test/ter46-legacy-seed.ts "$work/apps/cms/test/ter46-legacy-seed.ts"
(
  cd "$work"
  pnpm install --frozen-lockfile >/dev/null
  DATABASE_URL="$owner" pnpm --filter @illapa/cms migrate
  DATABASE_URL="$owner" pnpm --filter @illapa/cms attestation:key
  DATABASE_URL="$app" pnpm --filter @illapa/cms exec payload run test/unified-e2e-setup.ts
  TER46_BASELINE_OUT="$work/baseline.json" DATABASE_URL="$app" pnpm --filter @illapa/cms exec payload run test/ter46-legacy-seed.ts
)
test "$(q "SELECT count(*) FROM payload_migrations WHERE name = '20261205_232030_ter46_templates'")" = 0

# 3. This checkout: forward migration, read as illapa_app, rehearsal as the owner.
DATABASE_URL="$owner" pnpm --filter @illapa/cms migrate
DATABASE_URL="$owner" pnpm --filter @illapa/cms attestation:key
TER46_PHASE=read TER46_BASELINE="$work/baseline.json" DATABASE_URL="$app" NODE_ENV=production \
  pnpm --filter @illapa/cms exec payload run test/ter46-migration.integration.ts
oid="$(q 'SELECT oid FROM pg_database WHERE datname = current_database()')"
q "COMMENT ON DATABASE \"$clone\" IS '{\"purpose\":\"illapa-disposable\",\"databaseOid\":$oid,\"expiresAt\":$(date -u -d '+1 hour' +%s)}'"
TER46_PHASE=rehearsal TER46_BASELINE="$work/baseline.json" ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only ILLAPA_DISPOSABLE_DATABASE="$clone" \
  DATABASE_URL="$owner" pnpm --filter @illapa/cms exec payload run test/ter46-migration.integration.ts
echo 'TER-46/47: populated migration (read) and dependent down/up rehearsal passed'
