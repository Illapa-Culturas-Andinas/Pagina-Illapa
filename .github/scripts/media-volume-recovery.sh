#!/usr/bin/env bash
# Disposable CI-only proof: recover a PostgreSQL clone + archived media into an
# isolated Docker volume, then serve recovered assets from that cloned pair.
set -euo pipefail
test "${CI:-}" = "true"
test "${DATABASE_URL##*/}" = "illapa_ter10_test"
test "${ILLAPA_MEDIA_DIR:-}" = "/tmp/illapa-ter11-content-fixture"
: "${POSTGRES_SERVICE_ID:?CI disposable PostgreSQL container required}"
test -d "$ILLAPA_MEDIA_DIR"
test -n "$(find "$ILLAPA_MEDIA_DIR" -maxdepth 1 -type f -name '[0-9a-f]*' -print -quit)"
pg() { docker exec "$POSTGRES_SERVICE_ID" psql -U illapa -d illapa_ter10_recovered -At -v ON_ERROR_STOP=1 -c "$1"; }
test "$(pg "SELECT count(*)>0 FROM media WHERE manifest IS NOT NULL")" = t
test "$(pg "SELECT count(*)>0 FROM media_withdrawals")" = t

scratch="$(mktemp -d /tmp/illapa-media-recovery-XXXXXXXX)"
volume="illapa-media-recovery-${GITHUB_RUN_ID:-0}-$RANDOM"
cms_pid=""
cleanup() {
  if test -n "$cms_pid"; then kill "$cms_pid" 2>/dev/null || true; wait "$cms_pid" 2>/dev/null || true; fi
  docker volume rm -f "$volume" >/dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT

# Fixture writers are already stopped by the preceding CI step, and the
# recovered DB is the exact pg_dump clone verified by content-recovery.sh.
tar -C "$ILLAPA_MEDIA_DIR" -czf "$scratch/media-backup.tar.gz" .
docker volume create "$volume" >/dev/null
docker run --rm -v "$volume:/media" -v "$scratch:/backup:ro" postgres:17-alpine \
  sh -c 'tar -xzf /backup/media-backup.tar.gz -C /media'
docker run --rm -v "$volume:/media:ro" -v "$scratch:/backup" postgres:17-alpine \
  sh -c 'tar -czf /backup/recovered-volume.tar.gz -C /media .'
mkdir -p "$scratch/recovered-media"
tar -xzf "$scratch/recovered-volume.tar.gz" -C "$scratch/recovered-media"

# Every manifest reference (including withdrawn and superseded revisions)
# must be present and byte-identical after the actual Docker-volume restore.
count=0
while IFS= read -r hash; do
  [[ "$hash" =~ ^[a-f0-9]{64}$ ]] || { echo "Invalid manifest hash"; exit 1; }
  test -f "$ILLAPA_MEDIA_DIR/$hash"
  test -f "$scratch/recovered-media/$hash"
  test "$(sha256sum "$ILLAPA_MEDIA_DIR/$hash" | cut -d' ' -f1)" = "$hash"
  test "$(sha256sum "$scratch/recovered-media/$hash" | cut -d' ' -f1)" = "$hash"
  cmp -s "$ILLAPA_MEDIA_DIR/$hash" "$scratch/recovered-media/$hash"
  count=$((count + 1))
done < <(pg "SELECT DISTINCT value FROM media CROSS JOIN LATERAL jsonb_each_text(manifest) ORDER BY value")
test "$count" -gt 0

published="$(pg "SELECT revision FROM available_media WHERE state='published' AND kind='image' ORDER BY id LIMIT 1")"
withdrawn="$(pg "SELECT m.revision FROM media m JOIN media_withdrawals w ON w.media_id=m.id WHERE m.kind='image' ORDER BY m.id LIMIT 1")"
expected_hash="$(pg "SELECT manifest->>'card' FROM available_media WHERE revision='$published'")"
test -n "$published" && test -n "$withdrawn" && test -n "$expected_hash"

# The Next/Payload process points ONLY to the recovered database and files.
# No production or persistent data are accessed. The original fixture stays
# unchanged; this also proves recovered sessions and current media revocation.
base_url="${DATABASE_URL%/*}"
DATABASE_URL="$base_url/illapa_ter10_recovered" \
ILLAPA_MEDIA_DIR="$scratch/recovered-media" \
NODE_ENV=production pnpm --filter @illapa/cms start > "$scratch/recovered-cms.log" 2>&1 &
cms_pid="$!"
ready=0
for attempt in $(seq 1 45); do
  code="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/admin || true)"
  if test "$code" = 200 || test "$code" = 302 || test "$code" = 307 || test "$code" = 308; then ready=1; break; fi
  sleep 2
done
if test "$ready" != 1; then echo "Recovered CMS unavailable"; tail -40 "$scratch/recovered-cms.log"; exit 1; fi

ILLAPA_RECOVERED_PUBLISHED_REVISION="$published" \
ILLAPA_RECOVERED_WITHDRAWN_REVISION="$withdrawn" \
ILLAPA_RECOVERED_HASH="$expected_hash" \
node --input-type=module <<'NODE'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const base = 'http://127.0.0.1:3001'
const auth = async email => {
  const response = await fetch(base + '/api/users/login', {
    method: 'POST', headers: {'content-type':'application/json'},
    body: JSON.stringify({email,password:'ter10-disposable-editorial-password'})
  })
  assert.equal(response.status,200,'Recovered authentication must work')
  const body = await response.json()
  assert.ok(body.token)
  return {authorization:'JWT '+body.token}
}
const editor = await auth('ter10-editor@example.test')
const outsider = await auth('ter10-outsider@example.test')
const card = '/assets/'+process.env.ILLAPA_RECOVERED_PUBLISHED_REVISION+'/card'
const gone = '/assets/'+process.env.ILLAPA_RECOVERED_WITHDRAWN_REVISION+'/card'
const get = (path,headers={},method='GET') => fetch(base+path,{headers,method})
const available = await get(card,editor)
assert.equal(available.status,200,'Published recovered blob must still be accessible')
assert.equal(available.headers.get('content-type'),'image/webp')
const body = Buffer.from(await available.arrayBuffer())
assert.equal(createHash('sha256').update(body).digest('hex'),process.env.ILLAPA_RECOVERED_HASH)
const head = await get(card,editor,'HEAD')
assert.equal(head.status,200)
assert.equal(head.headers.get('content-length'),String(body.byteLength))
assert.equal((await get(card)).status,404,'Anonymous must not read media')
assert.equal((await get(card,outsider)).status,404,'Cross-site user must not read media')
for (const method of ['GET','HEAD']) for (const suffix of ['', '?preview=1'])
  assert.equal((await get(gone+suffix,editor,method)).status,404,'Withdrawn media must remain unavailable after recovery')
console.log('TER-11: recovered PostgreSQL + Docker media volume, hashes, authenticated GET/HEAD, cross-site and withdrawal passed')
NODE
echo "TER-11: verified $count referenced media hashes on recovered Docker volume and cloned PostgreSQL"
