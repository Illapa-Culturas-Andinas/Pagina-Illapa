import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, openSync, closeSync, readFileSync, existsSync, writeFileSync, unlinkSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'
import net from 'node:net'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const output = path.resolve('perf/results')
mkdirSync(output, { recursive: true })
for (const signal of ['baseline-ready', 'continue-after']) if (existsSync(path.join(output, signal))) unlinkSync(path.join(output, signal))
const env = { ...process.env, DATABASE_URL: 'postgres://perf:perf_synthetic_only@127.0.0.1:55432/illapa_perf_test',
  PAYLOAD_SECRET: 'synthetic-disposable-performance-secret-only', PUBLIC_READ_SITE_IDS: 'perf-a,perf-b',
  ILLAPA_MEDIA_DIR: path.join(output, 'media'), NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production',
  // Synthetic, disposable database only: the seed publishes through the attested workflow.
  ILLAPA_ATTESTATION_KEY_ID: 'perf-1', ILLAPA_ATTESTATION_KEY: 'ab'.repeat(32) }
// No caller-provided URL, port, container or media directory is accepted.
function command(bin, args, name, extra = {}) {
  const fd = openSync(path.join(output, `${name}.log`), 'w')
  const result = spawnSync(bin, args, { env: { ...env, ...extra }, stdio: ['ignore', fd, fd], shell: false })
  closeSync(fd)
  assert.equal(result.status, 0, `${name} failed: see perf/results/${name}.log (${result.error ?? ''})`)
}
const pnpm = process.platform === 'win32' ? 'pnpm.mjs' : 'pnpm'
const tool = process.platform === 'win32' ? process.execPath : pnpm
const prefix = process.platform === 'win32' ? [path.join(path.dirname(process.execPath), 'node_modules/pnpm/bin', pnpm)] : []
let server
let owned = false
try {
  await new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', reject)
    probe.listen(3102, '127.0.0.1', () => probe.close(resolve))
  })
  // docker run fails if that name already exists; never remove someone else's container.
  command('docker', ['run', '-d', '--name', 'illapa-perf-pg', '-p', '127.0.0.1:55432:5432', '-e', 'POSTGRES_USER=perf', '-e', 'POSTGRES_PASSWORD=perf_synthetic_only', '-e', 'POSTGRES_DB=illapa_perf_test', 'postgres:17', '-c', 'shared_preload_libraries=pg_stat_statements', '-c', 'pg_stat_statements.track=all'], 'docker')
  owned = true
  for (let i = 0; i < 60; i++) {
    // The image's init server listens only on the Unix socket and then restarts; TCP readiness means the final server.
    if (spawnSync('docker', ['exec', 'illapa-perf-pg', 'pg_isready', '-h', '127.0.0.1', '-U', 'perf', '-d', 'illapa_perf_test'], { stdio: 'ignore' }).status === 0) break
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  command('docker', ['exec', 'illapa-perf-pg', 'psql', '-U', 'perf', '-d', 'illapa_perf_test', '-v', 'ON_ERROR_STOP=1', '-c', `CREATE EXTENSION pg_stat_statements; DO $$ BEGIN EXECUTE format('COMMENT ON DATABASE illapa_perf_test IS %L', json_build_object('purpose','illapa-disposable','databaseOid',(SELECT oid::integer FROM pg_database WHERE datname=current_database()),'expiresAt',extract(epoch from now())::bigint+21600)::text); END $$;`], 'marker')
  command(tool, [...prefix, 'exec', 'payload', 'migrate'], 'migrate')
  command(tool, [...prefix, 'exec', 'payload', 'run', 'scripts/attestation-key.ts'], 'attestation-key')
  command(tool, [...prefix, 'exec', 'payload', 'run', 'perf/main.ts'], 'seed', { PERF_PHASE: 'seed' })
  command(tool, [...prefix, 'build'], 'build')
  const fd = openSync(path.join(output, 'server.log'), 'w')
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3102'], { env: { ...env, NODE_ENV: 'production' }, stdio: ['ignore', fd, fd], windowsHide: true })
  closeSync(fd)
  let ready = false
  for (let i = 0; i < 120; i++) {
    try { ready = (await fetch('http://127.0.0.1:3102/public/v1/content?siteId=perf-a&pathname=%2Fpages%2F0000%2F')).status === 200 } catch { /* starting */ }
    if (ready) break
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  assert.ok(ready, 'production server failed readiness')
  command(tool, [...prefix, 'exec', 'payload', 'run', process.env.PERF_QUERY_ONLY === '1' ? 'test/perf-query-budget.integration.ts' : 'perf/main.ts'], 'benchmark', { PERF_PHASE: process.env.PERF_FAULT_ONLY === '1' ? 'fault' : 'bench' })
  if (process.env.PERF_COMPARE === '1') {
    writeFileSync(path.join(output, 'baseline-ready'), 'baseline saved; waiting for continue-after')
    while (!existsSync(path.join(output, 'continue-after'))) await new Promise(resolve => setTimeout(resolve, 1000))
    server.kill()
    await new Promise(resolve => server.once('exit', resolve))
    command(tool, [...prefix, 'build'], 'after-build')
    const fdAfter = openSync(path.join(output, 'after-server.log'), 'w')
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3102'], { env, stdio: ['ignore', fdAfter, fdAfter], windowsHide: true })
    closeSync(fdAfter)
    for (let i = 0; i < 120; i++) {
      try { if ((await fetch('http://127.0.0.1:3102/public/v1/content?siteId=perf-a&pathname=%2Fpages%2F0000%2F')).status === 200) break } catch {}
      await new Promise(resolve => setTimeout(resolve, 500))
    }
    command(tool, [...prefix, 'exec', 'payload', 'run', 'perf/main.ts'], 'after-benchmark', { PERF_PHASE: 'bench', PERF_LABEL: 'after' })
  }
  command('docker', ['logs', 'illapa-perf-pg'], 'postgres')
  if (process.env.PERF_QUERY_ONLY !== '1') assert.match(readFileSync(path.join(output, 'postgres.log'), 'utf8'), /canceling statement due to statement timeout/, 'PostgreSQL must confirm statement cancellation')
} finally {
  if (owned) {
    const fd = openSync(path.join(output, 'postgres.log'), 'w')
    spawnSync('docker', ['logs', 'illapa-perf-pg'], { stdio: ['ignore', fd, fd] })
    closeSync(fd)
  }
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise(resolve => server.once('exit', resolve))
    server.kill()
    await stopped
  }
  if (owned) spawnSync('docker', ['rm', '-f', 'illapa-perf-pg'], { stdio: 'inherit' })
}
