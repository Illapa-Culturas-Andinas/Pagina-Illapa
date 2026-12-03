// Backup, restore and refusal rehearsal against a local, disposable, migrated database.
// Requires DATABASE_URL; set ILLAPA_POSTGRES_CONTAINER to use that container's client tools.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { cp, mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { test } from 'node:test'
import { databaseConfig, runPg } from './pg-utils.mjs'

const source = databaseConfig()
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(source.host), 'The rehearsal only runs against a local disposable database')

const run = (script, args, env = {}) => spawnSync(process.execPath, [path.join('tools', 'ops', script), ...args],
  { encoding: 'utf8', env: { ...process.env, ...env } })
const sql = (database, statement) => runPg('psql', ['--dbname', database, '--tuples-only', '--no-align',
  '--set', 'ON_ERROR_STOP=1', '--command', statement], { ...source, database }).trim()
const urlFor = database => {
  const url = new URL(process.env.DATABASE_URL)
  url.pathname = '/' + database
  return url.toString()
}

test('backup, verified restore into an attested empty clone, and fail-closed refusals', async () => {
  const work = await mkdtemp(path.join(tmpdir(), 'illapa-ops-'))
  const clone = 'illapa_disposable_' + randomBytes(16).toString('hex')
  // Everything runs on a private copy: the supplied database is only read.
  const scratch = 'illapa_rehearsal_' + randomBytes(16).toString('hex')
  const admin = source.database
  const before = sql(admin, 'SELECT count(*) FROM media')
  try {
    const seed = path.join(work, 'seed.dump')
    runPg('pg_dump', ['--format=custom', '--dbname', admin, '--file', seed], source)
    sql(admin, `CREATE DATABASE ${scratch}`)
    runPg('pg_restore', ['--exit-on-error', '--no-owner', '--no-privileges', '--dbname', scratch, seed], { ...source, database: scratch })
    const media = path.join(work, 'media-source')
    await mkdir(media)
    const blob = Buffer.from('synthetic private blob')
    const hash = createHash('sha256').update(blob).digest('hex')
    await writeFile(path.join(media, hash), blob)
    await writeFile(path.join(media, hash + '.in-progress'), 'temporary upload')
    // A real referenced row, so restore proves the database/blob relationship.
    // TER-34: media drafts need a current site editor, granted by an attested administrator.
    const grant = sql(scratch, `BEGIN;
      SELECT set_config('illapa.actor', (SELECT id::text FROM users WHERE role='administrator'
        AND (lock_until IS NULL OR lock_until<=now()) ORDER BY id LIMIT 1), true);
      INSERT INTO site_memberships (user_id,site_id,role,updated_at,created_at)
        SELECT u.id,s.id,'editor',now(),now() FROM users u CROSS JOIN sites s
        WHERE u.id::text <> current_setting('illapa.actor') AND (u.lock_until IS NULL OR u.lock_until<=now())
          AND NOT EXISTS (SELECT 1 FROM site_memberships m WHERE m.user_id=u.id AND m.site_id=s.id AND m.role='editor')
        ORDER BY u.id,s.id LIMIT 1;
      COMMIT;`)
    assert.ok(grant !== undefined)
    const reference = sql(scratch, `INSERT INTO media (site_id,rights_holder,license,rights_evidence,revision,state,author_id,manifest)
      SELECT m.site_id,'Rehearsal','Test only','Synthetic','${randomUUID()}','draft',m.user_id,'${JSON.stringify({ original: hash })}'::jsonb
      FROM site_memberships m JOIN users u ON u.id=m.user_id WHERE m.role='editor'
        AND (u.lock_until IS NULL OR u.lock_until<=now()) ORDER BY m.id LIMIT 1 RETURNING id`)
    assert.match(reference, /^\d+/, 'the rehearsal needs a database with at least one user and one site, as after the CMS integration suite')
    const backup = path.join(work, 'backup')
    const env = { ILLAPA_MEDIA_DIR: media, DATABASE_URL: urlFor(scratch) }

    assert.notEqual(run('backup.mjs', ['--output', backup], env).status, 0, 'a maintenance window is explicit')
    const created = run('backup.mjs', ['--output', backup, '--maintenance-window'], env)
    assert.equal(created.status, 0, created.stderr)
    assert.ok(!(created.stdout + created.stderr).includes(source.password || '\u0000'))
    assert.ok(!(await readFile(path.join(backup, 'manifest.json'), 'utf8')).includes('postgresql://'))
    assert.notEqual(run('backup.mjs', ['--output', backup, '--maintenance-window'], env).status, 0, 'never overwrite')
    assert.equal(run('schema-version.mjs', [], env).status, 0)
    assert.equal(run('verify-restore.mjs', ['--backup', backup, '--verify-only']).status, 0)

    const tampered = async change => {
      const copy = path.join(work, 'tampered-' + randomBytes(4).toString('hex'))
      await cp(backup, copy, { recursive: true })
      await change(copy)
      return run('verify-restore.mjs', ['--backup', copy, '--verify-only'])
    }
    assert.match((await tampered(copy => writeFile(path.join(copy, 'postgres.dump'), 'damaged'))).stderr, /checksum mismatch/)
    assert.match((await tampered(async copy => {
      const [name] = await readdir(path.join(copy, 'media'))
      await rm(path.join(copy, 'media', name))
    })).stderr, /Verification\/restore failed/)
    const manifest = change => async copy => {
      const file = path.join(copy, 'manifest.json')
      const value = JSON.parse(await readFile(file, 'utf8'))
      change(value)
      await writeFile(file, JSON.stringify(value))
    }
    for (const unsafe of [value => { value.media[0].path = '../outside' }, value => { value.media[0].path = 'sub/' + value.media[0].path },
      value => { value.postgresDump.file = '../postgres.dump' }]) {
      assert.match((await tampered(manifest(unsafe))).stderr, /unsafe path/)
    }
    assert.match((await tampered(manifest(value => { value.tableCounts = {} }))).stderr, /lacks table counts/)
    const damaged = path.join(work, 'damaged-source')
    await cp(media, damaged, { recursive: true })
    await writeFile(path.join(damaged, hash), 'damaged before backup')
    assert.match(run('backup.mjs', ['--output', path.join(work, 'damaged-backup'), '--maintenance-window'],
      { ...env, ILLAPA_MEDIA_DIR: damaged }).stderr, /does not match its hash/)
    await rm(path.join(damaged, hash))
    assert.match(run('backup.mjs', ['--output', path.join(work, 'missing-backup'), '--maintenance-window'],
      { ...env, ILLAPA_MEDIA_DIR: damaged }).stderr, /Referenced media absent/)

    sql(source.database, `CREATE DATABASE ${clone}`)
    const restore = () => run('verify-restore.mjs', ['--backup', backup, '--confirm-disposable'], {
      DESTINATION_DATABASE_URL: urlFor(clone), ILLAPA_RECOVERED_MEDIA_DIR: path.join(work, 'media-recovered') })
    assert.match(restore().stderr, /attestation/, 'an unattested destination is refused')
    const oid = sql(clone, 'SELECT oid FROM pg_database WHERE datname=current_database()')
    const expiresAt = Math.floor(Date.now() / 1000) + 3600
    sql(source.database, `COMMENT ON DATABASE ${clone} IS '${JSON.stringify({ purpose: 'illapa-disposable', databaseOid: Number(oid), expiresAt })}'`)
    sql(clone, 'CREATE SCHEMA leftover; CREATE FUNCTION leftover.noop() RETURNS integer LANGUAGE sql AS $$ SELECT 1 $$')
    assert.match(restore().stderr, /not empty/, 'objects outside public also block a restore')
    sql(clone, 'DROP SCHEMA leftover CASCADE')
    const restored = restore()
    assert.equal(restored.status, 0, restored.stderr)
    assert.equal((await readdir(path.join(work, 'media-recovered'))).length, 1)
    assert.match(restore().stderr, /not empty/)
    // Checksums cannot reveal an omitted table; comparing the restored set does.
    const partial = path.join(work, 'partial-backup')
    await cp(backup, partial, { recursive: true })
    await manifest(value => { delete value.tableCounts.users })(partial)
    sql(source.database, 'DROP DATABASE ' + clone + ' WITH (FORCE)')
    sql(source.database, 'CREATE DATABASE ' + clone)
    const freshOid = sql(clone, 'SELECT oid FROM pg_database WHERE datname=current_database()')
    sql(source.database, `COMMENT ON DATABASE ${clone} IS '${JSON.stringify({ purpose: 'illapa-disposable', databaseOid: Number(freshOid), expiresAt })}'`)
    const omitted = run('verify-restore.mjs', ['--backup', partial, '--confirm-disposable'], {
      DESTINATION_DATABASE_URL: urlFor(clone), ILLAPA_RECOVERED_MEDIA_DIR: path.join(work, 'media-partial') })
    assert.match(omitted.stderr, /Restored tables differ/)

    sql(clone, 'DELETE FROM payload_migrations WHERE name=(SELECT max(name) FROM payload_migrations)')
    assert.equal(run('schema-version.mjs', [], { DATABASE_URL: urlFor(clone) }).status, 10)
    sql(clone, "INSERT INTO payload_migrations (name,batch) VALUES ('29990101_000000_unknown',9)")
    assert.equal(run('schema-version.mjs', [], { DATABASE_URL: urlFor(clone) }).status, 12)
    assert.equal(sql(admin, 'SELECT count(*) FROM media'), before, 'the supplied database is unchanged')
  } finally {
    sql(source.database, `DROP DATABASE IF EXISTS ${scratch} WITH (FORCE)`)
    sql(source.database, `DROP DATABASE IF EXISTS ${clone} WITH (FORCE)`)
    await rm(work, { recursive: true, force: true })
  }
})
