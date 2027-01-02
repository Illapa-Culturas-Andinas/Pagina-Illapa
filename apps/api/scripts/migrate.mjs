import { readFile } from 'node:fs/promises'
import { pathToFileURL, URL } from 'node:url'
import process from 'node:process'
import pg from 'pg'

// Todas las relaciones que crea la versión 1, incluido el índice de la restricción de idempotencia.
const relations = ['schema_version', 'requests', 'requests_site_id_key_hash_key', 'outbox', 'outbox_due', 'events']

export async function migrate(pool, direction = 'up', disposableDatabase) {
  if (!['up', 'down'].includes(direction)) throw new Error('Invalid migration direction')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(32001001)')
    if (direction === 'down') {
      const result = await client.query(
        "SELECT current_database() AS name, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()",
      )
      if (
        disposableDatabase !== 'api_ter32_test' ||
        result.rows[0].name !== disposableDatabase ||
        result.rows[0].marker !== 'api:ter32:disposable'
      ) {
        throw new Error('Rollback requires attested disposable database')
      }
    }
    // La API es dueña de su base: nunca crea ni borra tablas junto a las de Payload.
    const cms =
      await client.query(`SELECT 1 FROM unnest(ARRAY['payload_migrations','payload_preferences','payload_kv']) AS name
      WHERE to_regclass('public.' || name) IS NOT NULL`)
    if (cms.rows.length) throw new Error('Inquiry database must not be the CMS database')
    const exists = await client.query("SELECT to_regclass('inquiry.schema_version') AS version")
    if (direction === 'down' || !exists.rows[0].version) {
      const sql = await readFile(new URL(`../migrations/001-inquiry.${direction}.sql`, import.meta.url), 'utf8')
      await client.query(sql)
    } else {
      const version = await client.query('SELECT version FROM inquiry.schema_version')
      if (version.rows.length !== 1 || version.rows[0].version !== 1) throw new Error('Unsupported schema version')
      const missing = await client.query(
        "SELECT name FROM unnest($1::text[]) AS name WHERE to_regclass('inquiry.' || name) IS NULL",
        [relations],
      )
      if (missing.rows.length) throw new Error('Inconsistent schema')
    }
    // Versión 2: el libro de reclamaciones, en su propio esquema.
    const claims = await client.query("SELECT to_regclass('claim.schema_version') AS version")
    if (direction === 'down' ? claims.rows[0].version : !claims.rows[0].version) {
      await client.query(await readFile(new URL(`../migrations/002-claim.${direction}.sql`, import.meta.url), 'utf8'))
    } else if (direction === 'up') {
      const missing = await client.query(
        "SELECT name FROM unnest($1::text[]) AS name WHERE to_regclass('claim.' || name) IS NULL",
        [['counters', 'records', 'records_mail_due']],
      )
      if (missing.rows.length) throw new Error('Inconsistent schema')
    }
    // Versión 3: constancia de cada uso del asistente de contenidos.
    const assistant = await client.query("SELECT to_regclass('assistant.schema_version') AS version")
    if (direction === 'down' ? assistant.rows[0].version : !assistant.rows[0].version) {
      await client.query(
        await readFile(new URL(`../migrations/003-assistant.${direction}.sql`, import.meta.url), 'utf8'),
      )
    } else if (direction === 'up') {
      const missing = await client.query("SELECT to_regclass('assistant.audit') AS audit")
      if (!missing.rows[0].audit) throw new Error('Inconsistent schema')
    }
    // Las sugerencias también dejan constancia. Al deshacer, desaparece con el esquema del asistente.
    if (direction === 'up') {
      const { rows } = await client.query('SELECT max(version) AS version FROM assistant.schema_version')
      if (rows[0].version < 2)
        await client.query(
          await readFile(new URL('../migrations/005-assistant-suggest.up.sql', import.meta.url), 'utf8'),
        )
    }
    // Versión 4: ventanas de los límites de peticiones, compartidas entre réplicas.
    const limits = await client.query("SELECT to_regclass('limits.schema_version') AS version")
    if (direction === 'down' ? limits.rows[0].version : !limits.rows[0].version) {
      await client.query(await readFile(new URL(`../migrations/004-limits.${direction}.sql`, import.meta.url), 'utf8'))
    } else if (direction === 'up') {
      const missing = await client.query("SELECT to_regclass('limits.windows') AS windows")
      if (!missing.rows[0].windows) throw new Error('Inconsistent schema')
    }
    // Claves con las que otros sistemas usan la API.
    const access = await client.query("SELECT to_regclass('access.schema_version') AS version")
    if (direction === 'down' ? access.rows[0].version : !access.rows[0].version) {
      await client.query(await readFile(new URL(`../migrations/006-access.${direction}.sql`, import.meta.url), 'utf8'))
    } else if (direction === 'up') {
      const missing = await client.query("SELECT to_regclass('access.keys') AS keys")
      if (!missing.rows[0].keys) throw new Error('Inconsistent schema')
    }
    // Dueño de cada clave y registro de uso. Al deshacer, desaparece con el esquema de las claves.
    if (direction === 'up') {
      const { rows } = await client.query('SELECT max(version) AS version FROM access.schema_version')
      if (rows[0].version < 2)
        await client.query(await readFile(new URL('../migrations/007-access-uses.up.sql', import.meta.url), 'utf8'))
      const missing = await client.query("SELECT to_regclass('access.uses') AS uses")
      if (!missing.rows[0].uses) throw new Error('Inconsistent schema')
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = new pg.Pool({ connectionString: process.env.INQUIRY_DATABASE_URL, connectionTimeoutMillis: 3000 })
  try {
    if (!process.env.INQUIRY_DATABASE_URL) throw new Error('Missing configuration')
    await migrate(pool, process.argv[2] ?? 'up', process.env.INQUIRY_DISPOSABLE_DATABASE)
    process.stdout.write('Inquiry migration complete\n')
  } catch {
    process.stderr.write('Inquiry migration failed\n')
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}
