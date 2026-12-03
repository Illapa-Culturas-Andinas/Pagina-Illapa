import { randomBytes } from 'node:crypto'
import { chmod, copyFile, lstat, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { databaseConfig, runPg } from './pg-utils.mjs'
import { blobName, referencedBlobsSQL, regularFile, sha256File, tableNamesSQL } from './media-files.mjs'

function arg(name) {
  const i = process.argv.indexOf(name)
  if (i < 0 || !process.argv[i + 1]) throw new Error(`Missing ${name}`)
  return process.argv[i + 1]
}

/** Copies every blob and verifies its content address; in-progress temporary files are skipped. */
async function copyMedia(source, destination) {
  await mkdir(destination, { mode: 0o700 })
  const manifest = []
  let skipped = 0
  for (const entry of (await readdir(source, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : 1)) {
    if (!entry.isFile()) throw new Error(`Unsupported entry in ILLAPA_MEDIA_DIR: ${entry.name}`)
    if (!blobName.test(entry.name)) { skipped++; continue }
    const target = path.join(destination, entry.name)
    await copyFile(path.join(source, entry.name), target, constants.COPYFILE_EXCL)
    await chmod(target, 0o600)
    const sha256 = await sha256File(target)
    if (sha256 !== entry.name) throw new Error(`Media content does not match its hash: ${entry.name}`)
    manifest.push({ path: entry.name, sha256, bytes: (await regularFile(target)).size })
  }
  return { manifest, skipped }
}

async function main() {
  const output = arg('--output')
  if (!process.argv.includes('--maintenance-window')) {
    throw new Error('Refusing backup outside an explicit maintenance window; pass --maintenance-window')
  }
  const mediaDir = process.env.ILLAPA_MEDIA_DIR
  if (!mediaDir) throw new Error('ILLAPA_MEDIA_DIR is required')
  const config = databaseConfig()
  const query = statement => runPg('psql', ['--dbname', config.database, '--tuples-only', '--no-align',
    '--set', 'ON_ERROR_STOP=1', '--command', statement], config).trim()

  const parent = path.dirname(path.resolve(output))
  await mkdir(parent, { recursive: true })
  try {
    await lstat(output)
    throw new Error('Backup destination already exists; refusing to overwrite')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  const temp = path.join(parent, `.${path.basename(output)}.${randomBytes(6).toString('hex')}.tmp`)
  await mkdir(temp, { mode: 0o700 })
  const dump = path.join(temp, 'postgres.dump')
  try {
    // TER-34: the attestation key never travels in a backup. A restore recreates
    // an empty vault; the owner installs the key again (DATABASE_ROLES.md).
    runPg('pg_dump', ['--format=custom', '--exclude-schema=illapa_vault', '--dbname', config.database, '--file', dump], config)
    await chmod(dump, 0o600)
    // These describe the database during the declared maintenance window. They are
    // read after the dump, so a writer that is still running makes restore fail.
    const appliedMigrations = JSON.parse(query(`SELECT COALESCE(json_agg(name ORDER BY name),'[]'::json) FROM payload_migrations`))
    const tableCounts = {}
    for (const tableName of JSON.parse(query(tableNamesSQL))) {
      tableCounts[tableName] = Number(query(`SELECT count(*) FROM public."${tableName.replaceAll('"', '""')}"`))
    }
    const { manifest: media, skipped } = await copyMedia(mediaDir, path.join(temp, 'media'))
    const stored = new Set(media.map(item => item.sha256))
    const missing = JSON.parse(query(referencedBlobsSQL)).filter(hash => !stored.has(hash))
    if (missing.length) throw new Error(`Referenced media absent from ILLAPA_MEDIA_DIR: ${missing.length}`)
    const manifest = {
      manifestVersion: 1,
      createdAt: new Date().toISOString(),
      postgresDump: { file: 'postgres.dump', sha256: await sha256File(dump), bytes: (await regularFile(dump)).size, format: 'custom' },
      appliedMigrations,
      tableCounts,
      media,
      mediaCount: media.length,
    }
    await writeFile(path.join(temp, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 })
    await rename(temp, output)
    console.log(`Backup created: ${output} (${media.length} media files, ${skipped} non-blob files skipped)`)
  } catch (error) {
    await rm(temp, { recursive: true, force: true })
    throw error
  }
}

main().catch(error => {
  console.error(`Backup failed: ${error.message}`)
  process.exit(1)
})
