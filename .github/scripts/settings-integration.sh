#!/usr/bin/env bash
# H: published site configuration, HTTP/Local API/media and the real panel.
set -euo pipefail
test "${CI:-}" = true
: "${POSTGRES_SERVICE_ID:?}" "${ILLAPA_DB_OWNER_PASSWORD:?}" "${ILLAPA_DB_APP_PASSWORD:?}" "${ILLAPA_DB_READONLY_PASSWORD:?}"
: "${ILLAPA_ATTESTATION_KEY_ID:?}" "${ILLAPA_ATTESTATION_KEY:?}" "${ILLAPA_E2E_PASSWORD:?}"
pg() { docker exec "$POSTGRES_SERVICE_ID" "$@"; }
clone="illapa_disposable_$(openssl rand -hex 16)"
pg createdb -U illapa "$clone"
cms_pid='' web_pid=''
cleanup() {
  if [ -n "$cms_pid" ]; then kill "$cms_pid" 2>/dev/null || true; fi
  if [ -n "$web_pid" ]; then kill "$web_pid" 2>/dev/null || true; fi
  cat /tmp/illapa-settings-cms.log /tmp/illapa-settings-web.log 2>/dev/null || true
  pg dropdb -U illapa --if-exists --force "$clone" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker exec -i -e ILLAPA_DB_OWNER_PASSWORD -e ILLAPA_DB_APP_PASSWORD -e ILLAPA_DB_READONLY_PASSWORD "$POSTGRES_SERVICE_ID" \
  psql -U illapa -d "$clone" -v ON_ERROR_STOP=1 -q -f - < infrastructure/database/roles.sql
port="${PG_HOST_PORT:-5432}"
owner="postgresql://illapa_owner:${ILLAPA_DB_OWNER_PASSWORD}@127.0.0.1:${port}/${clone}"
export DATABASE_URL="postgresql://illapa_app:${ILLAPA_DB_APP_PASSWORD}@127.0.0.1:${port}/${clone}"
export PUBLIC_READ_SITE_IDS=illapa-en,illapa-es,illapa-pt TER40_TEST_PASSWORD="$ILLAPA_E2E_PASSWORD"
export CMS_TEST_REST_URL=http://127.0.0.1:31641 CMS_BASE_URL=http://127.0.0.1:31641 TER40_WEB_URL=http://127.0.0.1:31642
export NODE_ENV=production NEXT_PUBLIC_SITE_READY=false
DATABASE_URL="$owner" pnpm --filter @illapa/cms migrate
DATABASE_URL="$owner" pnpm --filter @illapa/cms attestation:key
pnpm --filter @illapa/cms exec payload run test/ter40-seed.ts
pnpm --filter @illapa/cms build
pnpm --filter @illapa/cms exec next start --hostname 127.0.0.1 --port 31641 > /tmp/illapa-settings-cms.log 2>&1 &
cms_pid=$!
curl --silent --show-error --retry 60 --retry-connrefused --retry-delay 1 "$CMS_TEST_REST_URL/robots.txt" -o /dev/null
pnpm --filter @illapa/cms exec payload run test/ter40-settings.integration.ts
pnpm --filter @illapa/web build
pnpm --filter @illapa/web exec next start --hostname 127.0.0.1 --port 31642 > /tmp/illapa-settings-web.log 2>&1 &
web_pid=$!
curl --silent --show-error --retry 60 --retry-connrefused --retry-delay 1 "$TER40_WEB_URL/robots.txt" -o /dev/null
pnpm --filter @illapa/cms exec playwright test ter40-settings.spec.ts
