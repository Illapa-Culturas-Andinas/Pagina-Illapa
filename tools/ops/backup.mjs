import { createHash } from 'node:crypto'
import { mkdir, readdir, stat, copyFile, readFile, writeFile, rename, lstat, rm } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { randomBytes } from 'node:crypto'
import { databaseConfig, runPg } from './pg-utils.mjs'

function arg(name) {
  const i = process.argv.indexOf(name)
  if (i < 0 || !process.argv[i + 1]) throw new Error(`Missing ${name}`)
  return process.argv[i + 1]
}

async function shaFile(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex')
}

async function copyMedia(source, destination) {
  await mkdir(destination, { recursive: false })
  const files = []
  async function walk(current, relative = '') {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('Symbolic links are not permitted in ILLAPA_MEDIA_DIR')
      const full = path.join(current, entry.name)
      const rel = path.join(relative, entry.name)
      if (entry.isDirectory()) await walk(full, rel)
      else if (entry.isFile()) {
        await mkdir(path.dirname(path.join(destination, rel)), { recursive: true })
        await copyFile(full, path.join(destination, rel), 1)
        files.push(rel.replaceAll(path.sep, '/'))
      } else {
        throw new Error('Unsupported media directory entry')
      }
    }
  }
  await walk(source)
  const manifest = []
  for (const rel of files.sort()) {
    const file = path.join(destination, rel)
    manifest.push({ path: rel, sha256: await shaFile(file), bytes: (await stat(file)).size })
  }
  return manifest
}

async function main() {
  const output = arg('--output')
  if (!process.argv.includes('--maintenance-window')) {
    throw new Error('Refusing backup outside an explicit maintenance window; pass --maintenance-window')
  }
  const mediaDir = process.env.ILLAPA_MEDIA_DIR
  if (!mediaDir) throw new Error('ILLAPA_MEDIA_DIR is required')
  const config = databaseConfig()

  const parent = path.dirname(path.resolve(output))
  await mkdir(parent, { recursive: true })
  try {
    await lstat(output)
    throw new Error('Backup destination already exists; refusing to overwrite')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  const temp = path.join(parent, `.${path.basename(output)}.${randomBytes(6).toString('hex')}.tmp`)
  await mkdir(temp)
  const dump = path.join(temp, 'postgres.dump')
  try {
    runPg('pg_dump', ['--format=custom', '--dbname', config.database, '--file', dump], config)

    const migrationsJson = runPg('psql', [
      '--dbname', config.database,
      '--tuples-only', '--no-align',
      '--set', 'ON_ERROR_STOP=1',
      '--command', `SELECT COALESCE(json_agg(name ORDER BY name),'[]'::json) FROM payload_migrations`,
    ], config)
    const appliedMigrations = JSON.parse(migrationsJson.trim())

    const tableNamesJson = runPg('psql', [
      '--dbname', config.database,
      '--tuples-only', '--no-align',
      '--set', 'ON_ERROR_STOP=1',
      '--command', `SELECT json_agg(table_name ORDER BY table_name) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'`,
    ], config)
    const tableNames = JSON.parse(tableNamesJson.trim() || '[]')
    const tableCounts = {}
    for (const tableName of tableNames) {
      const quote = '"' + tableName.replaceAll('"', '""') + '"'
      const count = runPg('psql', [
        '--dbname', config.database, '--tuples-only', '--no-align',
        '--set', 'ON_ERROR_STOP=1', '--command', `SELECT count(*) FROM public.${quote}`,
      ], config).trim()
      tableCounts[tableName] = Number(count)
    }

    const media = await copyMedia(mediaDir, path.join(temp, 'media'))
    const manifest = {
      manifestVersion: 1,
      createdAt: new Date().toISOString(),
      postgresDump: { file: 'postgres.dump', sha256: await shaFile(dump), bytes: (await stat(dump)).size, format: 'custom' },
      appliedMigrations,
      tableCounts,
      media,
      mediaCount: media.length,
    }
    await writeFile(path.join(temp, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 })
    await rename(temp, output)
    console.log(`Backup created: ${output}`)
  } catch (error) {
    await rm(temp, { recursive: true, force: true })
    throw error
  }
}

main().catch(error => {
  console.error(`Backup failed: ${error.message}`)
  process.exit(1)
})
