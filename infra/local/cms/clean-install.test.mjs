import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const compose = await readFile(new URL('clean-install.compose.yaml', import.meta.url), 'utf8')
const script = await readFile(new URL('clean-install.ps1', import.meta.url), 'utf8')
const runbook = await readFile(new URL('../../../docs/runbooks/CLEAN_INSTALL.md', import.meta.url), 'utf8')

test('disposable Compose isolates the source checkout and mounts loopback only', () => {
  assert.match(compose, /^name: \${ILLAPA_CLEAN_PROJECT:\?Set ILLAPA_CLEAN_PROJECT}$/m)
  assert.match(compose, /\b127\.0\.0\.1:\${ILLAPA_CLEAN_HOST_PORT:\?}:3001\b/)
  assert.doesNotMatch(compose, /(?:3001:3001|5432:5432|55470|55440|55601|55611|55621|55631)/)
  assert.doesNotMatch(compose, /-\s+\.\.\/\.\.\/\.\.:\s*\/workspace/)
  assert.match(compose, /name: \${ILLAPA_CLEAN_PG_VOLUME:\?}/)
  assert.match(compose, /name: \${ILLAPA_CLEAN_MEDIA_VOLUME:\?}/)
  assert.match(compose, /environment: ILLAPA_CLEAN_SECRET_DB_APP_PASSWORD/)
  assert.match(compose, /\/run\/secrets\/database_app_password/)
  assert.match(compose, /pg_isready -h 127\.0\.0\.1/)
  // HU-00: el CMS del contenedor alcanza un frontend local igual que en compose.yaml.
  assert.match(compose, /^ {6}ILLAPA_LOCAL_FRONTEND_HOST: \${ILLAPA_LOCAL_FRONTEND_HOST:-host\.docker\.internal}$/m)
  assert.match(compose, /^ {4}extra_hosts:\r?\n {6}- "host\.docker\.internal:host-gateway"$/m)
})

test('script validates inventories, project and volume ownership before cleanup', () => {
  assert.match(script, /illapa-clean-\[a-z0-9\]/)
  assert.doesNotMatch(script, /down\s+-v|volume\s+prune|docker\s+system\s+prune/)
  assert.match(script, /"compose","ls","--all","--format","json"/)
  assert.match(script, /Could not safely inventory Compose projects/)
  assert.match(script, /com\.docker\.compose\.project/)
  assert.match(script, /com\.docker\.compose\.project\.config_files/)
  assert.match(script, /com\.docker\.compose\.volume/)
  assert.match(script, /com\.docker\.compose\.network/)
  assert.match(script, /Get-DockerNetworkNames/)
  assert.match(script, /Get-ProjectContainerIds \$Project/)
  assert.match(script, /--context \$script:DockerContext/)
  assert.match(script, /local Windows named-pipe endpoint/)
  assert.match(script, /-AllowMissingProject/)
  assert.match(script, /"rm",\$id/)
  assert.doesNotMatch(script, /"down","--remove-orphans"/)
  assert.match(script, /"ps","-a"/)
  assert.match(script, /Acquire-ProjectLock/)
  assert.match(script, /SetUP_INCOMPLETE_PROJECT|SETUP_INCOMPLETE_PROJECT/)
  assert.match(script, /ILLAPA_CLEAN_PROJECT/)
  assert.match(script, /payload_migrations/)
  assert.match(script, /ILLAPA_CLEAN_SECRET_ADMIN_PASSWORD/)
  assert.match(script, /55720/)
  assert.match(script, /55999/)
})

test('clean-state verification requires an administrator and checks exposure rows', () => {
  assert.match(script, /WHERE role = 'administrator'/)
  assert.match(script, /declarative_exposures/)
  assert.match(script, /administrators = 1/)
  assert.match(script, /Duplicate editorial-state verification key/)
})

test('runbook distinguishes migrations, bootstrap, fixtures and safe secret delivery', () => {
  for (const term of ['migraciones', 'bootstrap', 'fixtures', 'test seeds', 'down', 'ILLAPA_ALLOW_DESTRUCTIVE_DOWN']) {
    assert.match(runbook, new RegExp(term, 'i'))
  }
  assert.match(runbook, /no se crean.*sitios|sitios.*no se crean/i)
  assert.match(runbook, /no se crean.*páginas|páginas.*no se crean/i)
  assert.match(runbook, /Compose v2\.26/)
  assert.match(runbook, /declarative_exposures/)
  assert.match(runbook, /en el entorno de proceso dentro del contenedor/i)
  assert.match(runbook, /--role implementer/)
  assert.match(runbook, /illapa-security-review/)
  assert.match(runbook, /`status` muestra también los contenedores detenidos/i)
  assert.match(runbook, /puede reanudarse sin registro Compose/i)
})

test('PowerShell cleanup safeguards with mocked Docker', { skip: process.platform !== 'win32' }, () => {
  const mockTests = fileURLToPath(new URL('clean-install.mock-tests.ps1', import.meta.url))
  const result = spawnSync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    mockTests,
  ], { encoding: 'utf8' })

  assert.ifError(result.error)
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
})
