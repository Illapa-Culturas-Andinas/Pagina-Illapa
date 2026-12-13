#!/usr/bin/env bash
# Readiness must initialize Payload, not just Next's static routes. Fail on
# the first HTTP error; only connection refusal during startup is expected.
set -euo pipefail
origin="${1:?CMS origin required}"
body="$(mktemp)"
trap 'rm -f "$body"' EXIT
for attempt in $(seq 1 60); do
  code="$(curl --silent --show-error --output "$body" --write-out '%{http_code}' "$origin/api/users/me" || true)"
  case "$code" in
    200)
      node --input-type=module - "$body" <<'NODE'
import assert from 'node:assert/strict'
import fs from 'node:fs'
assert.equal(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).user, null,
  'Anonymous Payload readiness must return user:null')
NODE
      exit 0
      ;;
    000) sleep 1 ;;
    *) echo "Payload readiness failed: HTTP $code" >&2; cat "$body" >&2; exit 1 ;;
  esac
done
echo 'Payload did not accept connections within the startup window' >&2
exit 1
