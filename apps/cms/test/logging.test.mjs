import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildConfig, getPayload } from 'payload'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { safeLoggerOptions } from '../src/logging/safeLogger.ts'

// Fuera de producción Payload abre un websocket de recarga en caliente contra localhost:3000.
// Si algo escucha ahí (la web en marcha), la conexión mantiene vivo el proceso y la prueba no termina.
process.env.DISABLE_PAYLOAD_HMR = 'true'

const chunks = []
const payload = await getPayload({
  config: buildConfig({
    secret: 'disposable-logger-test-secret',
    collections: [],
    db: postgresAdapter({ push: false, pool: { connectionString: 'postgresql://unused/unused' } }),
    logger: { options: safeLoggerOptions, destination: { write: chunk => chunks.push(String(chunk)) } },
  }),
  disableDBConnect: true,
  disableOnInit: true,
})
after(async () => { await payload.destroy() })

test('actual Payload/Pino logger removes SQL parameters, cause, stack and interpolated SQL', () => {
  const sensitive = ['logger-fixture@example.test', 'private-salt-sentinel', 'private-hash-sentinel', 'private-password-sentinel']
  const raw = 'Failed query: insert into "users" (email, salt, hash) values ($1, $2, $3)\nparams: ' + sensitive.join(',')
  const cause = Object.assign(new Error(sensitive.join(',')), { code: '23514', detail: sensitive.join(',') })
  const error = Object.assign(new Error(raw, { cause }), { name: 'DrizzleQueryError', query: raw, params: sensitive })
  error.stack = raw
  const offset = chunks.length
  payload.logger.error({ err: error })
  payload.logger.error({ err: error, msg: raw })
  payload.logger.error(error, raw)
  payload.logger.error('Failure: %s', raw)
  payload.logger.error({ nested: { error, email: sensitive[0], salt: sensitive[1], hash: sensitive[2], password: sensitive[3] } }, 'Nested failure')
  const output = chunks.slice(offset).join('')
  for (const value of sensitive) assert.equal(output.includes(value), false, 'sensitive sentinel leaked')
  assert.equal(output.includes('Failed query:'), false)
  assert.equal(output.includes('params:'), false)
  assert.ok(output.includes('Database operation failed; details redacted'))
  assert.ok(output.includes('23514'), 'retain safe SQLSTATE for diagnosis')
  assert.equal(error.message, raw, 'logging must not mutate the error or transactional behavior')
})

test('cyclic and already-serialized errors are safe and ordinary diagnostics remain available', () => {
  const offset = chunks.length
  const cyclic = { operation: 'revocation', email: 'cycle-fixture@example.test' }
  cyclic.self = cyclic
  payload.logger.error({ err: { type: 'DrizzleQueryError', message: 'Failed query: hidden', params: ['hidden-hash'] } })
  payload.logger.info(cyclic, 'Administrative operation completed')
  const output = chunks.slice(offset).join('')
  assert.equal(output.includes('hidden-hash'), false)
  assert.equal(output.includes('cycle-fixture@example.test'), false)
  assert.ok(output.includes('Administrative operation completed'))
  assert.ok(output.includes('revocation'))
})

test('CLI failure reporting exits unsuccessfully without letting payload run print a raw SQL error', () => {
  const moduleUrl = new URL('../src/logging/safeLogger.ts', import.meta.url).href
  const script = `import { reportCliFailure } from ${JSON.stringify(moduleUrl)};
    const error = Object.assign(new Error('Failed query: hidden; params: cli-salt-sentinel, cli-fixture@example.test'), { params: ['cli-hash-sentinel'] });
    await reportCliFailure('Provisioning failed', error);`
  const directory = mkdtempSync(join(tmpdir(), 'illapa-log-test-'))
  const fixture = join(directory, 'failure.mts')
  try {
    writeFileSync(fixture, script)
    const cli = fileURLToPath(new URL('../node_modules/payload/bin.js', import.meta.url))
    const result = spawnSync(process.execPath, [cli, 'run', fixture], { encoding: 'utf8', timeout: 20000 })
    assert.equal(result.status, 1, 'Payload CLI must not overwrite the failure exit status')
    const output = result.stdout + result.stderr
    for (const value of ['cli-salt-sentinel', 'cli-hash-sentinel', 'cli-fixture@example.test', 'Failed query:']) {
      assert.equal(output.includes(value), false, 'CLI sensitive sentinel leaked')
    }
    assert.ok(output.includes('Database operation failed; details redacted'))
  } finally {
    rmSync(fixture)
    rmdirSync(directory)
  }
})
