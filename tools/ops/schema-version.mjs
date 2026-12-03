import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { databaseConfig, runPg } from './pg-utils.mjs'

async function codeMigrations() {
  const dir = path.resolve(process.cwd(), 'apps/cms/src/migrations')
  const names = new Set()
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isFile()) continue
    if (!/\.(ts|json)$/.test(entry.name)) continue
    if (entry.name === 'index.ts') continue
    names.add(entry.name.replace(/\.(ts|json)$/,''))
  }
  return [...names].sort()
}

async function main() {
  const config = databaseConfig()
  const code = await codeMigrations()
  const tableExists = runPg('psql', [
    '--dbname', config.database,
    '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1',
    '--command', `SELECT to_regclass('public.payload_migrations') IS NOT NULL`,
  ], config).trim()
  let applied = []
  if (tableExists === 't') {
    const json = runPg('psql', [
      '--dbname', config.database,
      '--tuples-only', '--no-align',
      '--set', 'ON_ERROR_STOP=1',
      '--command', `SELECT COALESCE(json_agg(name ORDER BY name),'[]'::json) FROM payload_migrations`,
    ], config)
    applied = JSON.parse(json.trim())
  }
  const codeSet = new Set(code)
  const appliedSet = new Set(applied)
  const pending = code.filter(name => !appliedSet.has(name))
  const unknown = applied.filter(name => !codeSet.has(name))

  const report = { code: code.length, applied: applied.length, pending, unknown }
  console.log(JSON.stringify(report))
  if (pending.length && unknown.length) process.exit(12)
  if (unknown.length) process.exit(11)
  if (pending.length) process.exit(10)
  console.log('Schema version matches migration code')
}

main().catch(error => {
  console.error(`Schema version check failed: ${error.message}`)
  process.exit(2)
})
