import { readFile, mkdir, readdir, stat, copyFile, lstat, rm, rename } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { createHash } from 'node:crypto'
import { databaseConfig, runPg } from './pg-utils.mjs'
import { randomBytes } from 'node:crypto'

function arg(name) {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

function shaFileBuffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

async function main() {
  const backup = arg('--backup')
  if (!backup) throw new Error('Missing --backup')
  const manifestPath = path.join(backup, 'manifest.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  if (manifest.manifestVersion !== 1) throw new Error('Unsupported manifest version')
  const dumpPath = path.join(backup, manifest.postgresDump.file)
  const dumpBuffer = await readFile(dumpPath)
  if (shaFileBuffer(dumpBuffer) !== manifest.postgresDump.sha256) throw new Error('PostgreSQL dump checksum mismatch')
  if (dumpBuffer.length !== manifest.postgresDump.bytes) throw new Error('PostgreSQL dump size mismatch')

  // A manifest never directs reads or writes outside the backup and destination.
  const contained = value => typeof value === 'string' && value && !path.isAbsolute(value) &&
    !value.split(/[\\/]/).some(part => part === '..' || part === '' || part.includes(':'))
  if (manifest.postgresDump.file !== 'postgres.dump' || !manifest.media.every(item => contained(item.path))) {
    throw new Error('Manifest contains an unsafe path')
  }
  for (const item of manifest.media) {
    if (!/^[a-f0-9]{64}$/.test(item.sha256)) throw new Error(`Invalid media hash for ${item.path}`)
    const file = path.join(backup, 'media', item.path)
    const buffer = await readFile(file)
    if (shaFileBuffer(buffer) !== item.sha256) throw new Error(`Media checksum mismatch: ${item.path}`)
    if (buffer.length !== item.bytes) throw new Error(`Media size mismatch: ${item.path}`)
  }

  if (process.argv.includes('--verify-only')) {
    console.log(`Verified backup checksums: ${manifest.mediaCount} media files`)
    return
  }

  const destinationUrl = process.env.DESTINATION_DATABASE_URL
  if (!destinationUrl) throw new Error('Missing DESTINATION_DATABASE_URL')
  const destination = databaseConfig(destinationUrl)
  if (!process.argv.includes('--confirm-disposable')) {
    throw new Error('Missing --confirm-disposable: destination must be explicitly confirmed disposable')
  }
  if (!/^illapa_disposable_[a-f0-9]{32}$/.test(destination.database)) {
    throw new Error('Destination database name is not an attested disposable name')
  }

  const oidText = runPg('psql', [
    '--dbname', destination.database, '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1', '--command',
    'SELECT oid FROM pg_database WHERE datname=current_database()',
  ], destination).trim()
  const comment = runPg('psql', [
    '--dbname', destination.database, '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1', '--command',
    'SELECT COALESCE(shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()), \'pg_database\'),\'\')',
  ], destination).trim()
  let attestation
  try { attestation = JSON.parse(comment) } catch { throw new Error('Destination has no valid disposable attestation') }
  if (attestation.purpose !== 'illapa-disposable' || String(attestation.databaseOid) !== oidText) {
    throw new Error('Destination disposable attestation does not match its database')
  }
  if (!Number.isInteger(attestation.expiresAt) || attestation.expiresAt <= Math.floor(Date.now()/1000) || attestation.expiresAt - Math.floor(Date.now()/1000) > 86400) {
    throw new Error('Destination disposable attestation is expired or invalid')
  }

  const existing = runPg('psql', [
    '--dbname', destination.database, '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1', '--command',
    `SELECT count(*) FROM pg_tables WHERE schemaname='public'`,
  ], destination).trim()
  if (Number(existing) !== 0) throw new Error('Destination is not empty')

  runPg('pg_restore', [
    '--exit-on-error', '--no-owner', '--no-privileges',
    '--dbname', destination.database, dumpPath,
  ], destination)

  const migrations = runPg('psql', [
    '--dbname', destination.database, '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1', '--command',
    `SELECT COALESCE(json_agg(name ORDER BY name),'[]'::json) FROM payload_migrations`,
  ], destination).trim()
  const restoredMigrations = JSON.parse(migrations)
  if (JSON.stringify([...restoredMigrations].sort()) !== JSON.stringify([...manifest.appliedMigrations].sort())) {
    throw new Error('Restored migration list differs from backup manifest')
  }

  for (const [table, expected] of Object.entries(manifest.tableCounts || {})) {
    const quote = '"' + table.replaceAll('"', '""') + '"'
    const count = Number(runPg('psql', [
      '--dbname', destination.database, '--tuples-only', '--no-align',
      '--set', 'ON_ERROR_STOP=1', '--command',
      `SELECT count(*) FROM public.${quote}`,
    ], destination).trim())
    if (count !== expected) throw new Error(`Restored row count mismatch for table ${table}`)
  }

  const hashesJson = runPg('psql', [
    '--dbname', destination.database, '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1', '--command',
    `SELECT COALESCE(json_agg(DISTINCT value),'[]'::json) FROM media CROSS JOIN LATERAL jsonb_each_text(manifest)`,
  ], destination).trim()
  const referenced = JSON.parse(hashesJson)
  for (const hash of referenced) {
    if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('Database contains an invalid media manifest hash')
    const item = manifest.media.find(entry => entry.path === hash || entry.path.endsWith(`/${hash}`) || path.basename(entry.path) === hash)
    if (!item) throw new Error(`Referenced media missing from backup: ${hash}`)
    // Blobs are content addressed: damage that predates the backup must not pass.
    if (item.sha256 !== hash) throw new Error(`Referenced media content does not match its hash: ${hash}`)
  }

  const mediaDestination = process.env.ILLAPA_RECOVERED_MEDIA_DIR
  if (mediaDestination) {
    const resolved = path.resolve(mediaDestination)
    let destinationExists = false
    try {
      const entries = await readdir(resolved)
      destinationExists = true
      if (entries.length !== 0) throw new Error('Recovered media destination is not empty')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    if (!destinationExists) await mkdir(path.dirname(resolved), { recursive: true })
    if (destinationExists) {
      for (const item of manifest.media) {
        const source = path.join(backup, 'media', item.path)
        const target = path.join(resolved, item.path)
        await mkdir(path.dirname(target), { recursive: true })
        await copyFile(source, target)
      }
    } else {
    const temp = path.join(path.dirname(resolved), `.${path.basename(resolved)}.${randomBytes(6).toString('hex')}.tmp`)
    await mkdir(temp)
    try {
      for (const item of manifest.media) {
        const source = path.join(backup, 'media', item.path)
        const target = path.join(temp, item.path)
        await mkdir(path.dirname(target), { recursive: true })
        await copyFile(source, target)
      }
      await rename(temp, resolved)
    } catch (error) {
      await rm(temp, { recursive: true, force: true })
      throw error
    }
    }
  }
  console.log(`Restore verified: ${restoredMigrations.length} migrations, ${referenced.length} referenced media hashes`)
}

main().catch(error => {
  console.error(`Verification/restore failed: ${error.message}`)
  process.exit(1)
})
