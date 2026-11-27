import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, readdir, readFile, rename, rm, rmdir } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { databaseConfig, runPg } from './pg-utils.mjs'
import { blobName, referencedBlobsSQL, regularFile, sha256File, tableNamesSQL } from './media-files.mjs'

function arg(name) {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

const record = value => !!value && typeof value === 'object' && !Array.isArray(value)

/** The manifest is validated completely before any file it names is opened. */
async function verifyBackup(backup) {
  await regularFile(path.join(backup, 'manifest.json'))
  const manifest = JSON.parse(await readFile(path.join(backup, 'manifest.json'), 'utf8'))
  if (manifest.manifestVersion !== 1) throw new Error('Unsupported manifest version')
  const { postgresDump: dump, media, tableCounts, appliedMigrations } = manifest
  if (!record(dump) || dump.file !== 'postgres.dump' || !Array.isArray(media) ||
    !media.every(item => record(item) && blobName.test(item.path ?? '') && item.sha256 === item.path) ||
    new Set(media.map(item => item.path)).size !== media.length) {
    throw new Error('Manifest contains an unsafe path or an entry that is not content addressed')
  }
  if (!record(tableCounts) || !Object.keys(tableCounts).length || !Object.values(tableCounts).every(Number.isSafeInteger) ||
    !Array.isArray(appliedMigrations) || !appliedMigrations.length) throw new Error('Manifest lacks table counts or migrations')
  if (!(await lstat(path.join(backup, 'media'))).isDirectory()) throw new Error('Backup media directory is not a directory')
  const check = async (file, expected, label) => {
    const info = await regularFile(file)
    if (info.size !== expected.bytes || await sha256File(file) !== expected.sha256) throw new Error(`${label} checksum mismatch`)
  }
  await check(path.join(backup, 'postgres.dump'), dump, 'PostgreSQL dump')
  for (const item of media) await check(path.join(backup, 'media', item.path), item, `Media ${item.path}`)
  return manifest
}

/** Absent or empty only. Checked before the database is touched. */
async function emptyMediaDestination(directory) {
  try {
    if (!(await lstat(directory)).isDirectory() || (await readdir(directory)).length) {
      throw new Error('Recovered media destination is not empty')
    }
    return true
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return false
  }
}

async function restoreMedia(backup, media, destination, exists) {
  await mkdir(path.dirname(destination), { recursive: true })
  const temp = path.join(path.dirname(destination), `.${path.basename(destination)}.${randomBytes(6).toString('hex')}.tmp`)
  await mkdir(temp, { mode: 0o700 })
  try {
    for (const item of media) {
      const target = path.join(temp, item.path)
      await copyFile(path.join(backup, 'media', item.path), target, constants.COPYFILE_EXCL)
      await chmod(target, 0o600)
      if (await sha256File(target) !== item.sha256) throw new Error(`Recovered media checksum mismatch: ${item.path}`)
    }
    // All or nothing: an existing empty directory is replaced by the complete copy.
    if (exists) await rmdir(destination)
    await rename(temp, destination)
  } catch (error) {
    await rm(temp, { recursive: true, force: true })
    throw error
  }
}

async function main() {
  const backup = arg('--backup')
  if (!backup) throw new Error('Missing --backup')
  const manifest = await verifyBackup(backup)

  if (process.argv.includes('--verify-only')) {
    console.log(`Verified backup checksums: ${manifest.media.length} media files`)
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
  const query = statement => runPg('psql', ['--dbname', destination.database, '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1', '--command', statement], destination).trim()

  const oid = query('SELECT oid FROM pg_database WHERE datname=current_database()')
  const comment = query("SELECT COALESCE(shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()), 'pg_database'),'')")
  let attestation
  try { attestation = JSON.parse(comment) } catch { throw new Error('Destination has no valid disposable attestation') }
  if (attestation.purpose !== 'illapa-disposable' || String(attestation.databaseOid) !== oid) {
    throw new Error('Destination disposable attestation does not match its database')
  }
  const remaining = attestation.expiresAt - Math.floor(Date.now() / 1000)
  if (!Number.isInteger(attestation.expiresAt) || remaining <= 0 || remaining > 86400) {
    throw new Error('Destination disposable attestation is expired or invalid')
  }
  const objects = query(`WITH own AS (SELECT oid,nspname FROM pg_namespace
      WHERE nspname NOT LIKE 'pg\\_%' AND nspname<>'information_schema')
    SELECT (SELECT count(*) FROM own WHERE nspname<>'public')
    + (SELECT count(*) FROM pg_class c JOIN own ON own.oid=c.relnamespace)
    + (SELECT count(*) FROM pg_type t JOIN own ON own.oid=t.typnamespace WHERE t.typtype IN ('e','d','r'))
    + (SELECT count(*) FROM pg_proc p JOIN own ON own.oid=p.pronamespace)`)
  if (Number(objects) !== 0) throw new Error('Destination is not empty')

  const mediaDestination = process.env.ILLAPA_RECOVERED_MEDIA_DIR && path.resolve(process.env.ILLAPA_RECOVERED_MEDIA_DIR)
  if (manifest.media.length && !mediaDestination) throw new Error('Missing ILLAPA_RECOVERED_MEDIA_DIR for a backup with media')
  const mediaExists = mediaDestination ? await emptyMediaDestination(mediaDestination) : false

  runPg('pg_restore', ['--exit-on-error', '--no-owner', '--no-privileges', '--dbname', destination.database,
    path.join(backup, 'postgres.dump')], destination)

  const restored = JSON.parse(query(`SELECT COALESCE(json_agg(name ORDER BY name),'[]'::json) FROM payload_migrations`))
  if (JSON.stringify([...restored].sort()) !== JSON.stringify([...manifest.appliedMigrations].sort())) {
    throw new Error('Restored migration list differs from backup manifest')
  }
  const tables = JSON.parse(query(tableNamesSQL))
  if (JSON.stringify([...tables].sort()) !== JSON.stringify(Object.keys(manifest.tableCounts).sort())) {
    throw new Error('Restored tables differ from backup manifest')
  }
  for (const table of tables) {
    if (Number(query(`SELECT count(*) FROM public."${table.replaceAll('"', '""')}"`)) !== manifest.tableCounts[table]) {
      throw new Error(`Restored row count mismatch for table ${table}`)
    }
  }
  const stored = new Set(manifest.media.map(item => item.sha256))
  const referenced = JSON.parse(query(referencedBlobsSQL))
  for (const hash of referenced) {
    if (!stored.has(hash)) throw new Error(`Referenced media missing from backup: ${hash}`)
  }
  if (mediaDestination) await restoreMedia(backup, manifest.media, mediaDestination, mediaExists)
  // TER-34: --no-privileges drops grants. The restoring role (illapa_owner) reapplies
  // the role matrix kept in the schema; a no-op for roles that are not provisioned.
  if (query(`SELECT to_regprocedure('public.illapa_apply_privileges()') IS NOT NULL`) === 't') {
    query('SELECT public.illapa_apply_privileges()')
  }
  console.log(`Restore verified: ${restored.length} migrations, ${referenced.length} referenced media hashes`)
}

main().catch(error => {
  console.error(`Verification/restore failed: ${error.message}`)
  process.exit(1)
})
