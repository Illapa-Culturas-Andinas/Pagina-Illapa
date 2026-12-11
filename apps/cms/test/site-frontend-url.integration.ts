/** HU-00 (RF-03, RF-03b) · Registrar la web de un sitio.
 *
 * Se ejecuta como `illapa_app` sobre una base desechable ya migrada, sin
 * servidor del CMS: las webs son servidores HTTP locales que levanta la prueba.
 *   DATABASE_URL=postgresql://illapa_app:…/illapa_ter45_test pnpm --filter @illapa/cms test:site-frontend
 * Solo datos sintéticos.
 */
import assert from 'node:assert/strict'
import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { attestAuthorityActor } from '../src/operations/identityAttestation'

const database = new URL(process.env.DATABASE_URL ?? '')
assert.equal(decodeURIComponent(database.username), 'illapa_app', 'se ejecuta con el rol de ejecución del CMS')
assert.match(database.pathname, /^\/illapa_(?:ter45_test|disposable_[a-f0-9]{32})$/, 'requiere una base desechable')

const payload = await getPayload({ config })
const password = 'hu00-disposable-password-20-plus'
const stamp = Date.now().toString(36)
// Drizzle envuelve el error de PostgreSQL en `cause`; el pool lo entrega tal cual.
const pgCode = (error: unknown) => String(Reflect.get(error as object, 'code') ?? Reflect.get(Reflect.get(error as object, 'cause') ?? {}, 'code'))
const blocked = (error: unknown) => pgCode(error) === '42501'
const markets = [['illapa-en', 'en'], ['illapa-es', 'es'], ['illapa-pt', 'pt']] as const

type DB = typeof payload.db.drizzle
/** Una transacción del rol de ejecución, como las que abre el CMS; siempre se revierte salvo `commit`. */
async function transaction<T>(run: (db: DB) => Promise<T>, commit = false): Promise<T> {
  const id = await payload.db.beginTransaction()
  assert.ok(id != null)
  try {
    const result = await run(payload.db.sessions?.[id]?.db as DB)
    if (commit) await payload.db.commitTransaction(id)
    else await payload.db.rollbackTransaction(id)
    return result
  } catch (error) {
    await payload.db.rollbackTransaction(id)
    throw error
  }
}
const events = async (site: number) => (await payload.db.pool.query<{
  id: string; actor_id: number | null; entity: string; operation: string
  before_data: Record<string, unknown> | null; after_data: Record<string, unknown> | null
}>(`SELECT id::text, actor_id, entity, operation, before_data, after_data FROM authorization_events
  WHERE entity = 'sites' AND COALESCE(after_data->>'id', before_data->>'id') = $1 ORDER BY id`, [String(site)])).rows

type AuditRow = Awaited<ReturnType<typeof events>>[number]
const plain = (event: AuditRow) => ({ actor_id: event.actor_id, entity: event.entity, operation: event.operation,
  before_data: event.before_data, after_data: event.after_data })

async function fixtures(payload: Payload) {
  const adminEmail = 'hu00-admin@example.test'
  const existing = (await payload.find({ collection: 'users', where: { email: { equals: adminEmail } }, depth: 0, overrideAccess: true })).docs[0]
  let admin = existing
  if (!admin) {
    const first = (await payload.find({ collection: 'users', where: { role: { equals: 'administrator' } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
    admin = first
      ? await payload.create({ collection: 'users', user: { ...first, collection: 'users' }, overrideAccess: false, data: { email: adminEmail, password, role: 'administrator' } })
      : await provisionAdministrator(payload, adminEmail, password)
  }
  const adminUser = { ...admin, collection: 'users' } as TypedUser
  const member = { ...await payload.create({ collection: 'users', user: adminUser, overrideAccess: false,
    data: { email: `hu00-member-${stamp}@example.test`, password, role: 'member' } }), collection: 'users' } as TypedUser
  const sites = []
  for (const [siteId, primaryLocale] of markets) {
    const found = (await payload.find({ collection: 'sites', where: { siteId: { equals: siteId } }, depth: 0, overrideAccess: true })).docs[0]
    sites.push(found ?? await payload.create({ collection: 'sites', user: adminUser, overrideAccess: false,
      data: { siteId, name: `Illapa ${primaryLocale.toUpperCase()}`, primaryLocale, market: 'global', status: 'draft' } }))
  }
  return { admin: adminUser, member, sites }
}

try {
  assert.equal((await payload.db.pool.query<{ user: string }>('SELECT current_user AS "user"')).rows[0]?.user, 'illapa_app')
  const { admin, member } = await fixtures(payload)

  // ── Base de datos: columna opcional, actor atestiguado y auditoría inmutable ──
  const { rows: [column] } = await payload.db.pool.query(`SELECT is_nullable, data_type FROM information_schema.columns
    WHERE table_name = 'sites' AND column_name = 'frontend_url'`)
  assert.deepEqual(column, { is_nullable: 'YES', data_type: 'character varying' })
  const scratch = `hu00-sql-${stamp}`
  const { rows: [raw] } = await payload.db.pool.query<{ id: number }>(`INSERT INTO sites (site_id, name, primary_locale, market, status, updated_at, created_at)
    VALUES ($1, 'HU-00 SQL', 'es', 'global', 'draft', now(), now()) RETURNING id`, [scratch])
  assert.deepEqual(await events(raw.id), [], 'un sitio sin URL no genera evento')

  // Con la credencial de ejecución, sin el CMS, la URL no se puede fijar, cambiar ni insertar.
  await assert.rejects(payload.db.pool.query(`UPDATE sites SET frontend_url = 'http://localhost:3000' WHERE id = $1`, [raw.id]), blocked)
  await assert.rejects(payload.db.pool.query(`INSERT INTO sites (site_id, name, primary_locale, market, status, frontend_url, updated_at, created_at)
    VALUES ($1, 'HU-00 SQL', 'es', 'global', 'draft', 'http://localhost:3000', now(), now())`, [scratch + '-b']), blocked)
  // Nombrar a un administrador real sin la atestación del CMS no basta.
  await assert.rejects(transaction(async db => {
    await db.execute(sql`SELECT set_config('illapa.actor', ${String(admin.id)}, true)`)
    await db.execute(sql`UPDATE sites SET frontend_url = 'http://localhost:3000' WHERE id = ${raw.id}`)
  }), blocked)
  // Un actor atestiguado sin el permiso de gestión de sitios tampoco.
  await assert.rejects(transaction(async db => {
    await attestAuthorityActor(db, Number(member.id))
    await db.execute(sql`UPDATE sites SET frontend_url = 'http://localhost:3000' WHERE id = ${raw.id}`)
  }), blocked)
  // Los demás datos del sitio no exigen actor: la restricción es solo de la URL.
  await payload.db.pool.query(`UPDATE sites SET name = 'HU-00 SQL (renombrado)' WHERE id = $1`, [raw.id])
  assert.deepEqual(await events(raw.id), [])

  // Con actor atestiguado y permiso: se guarda y queda el evento con antes y después.
  const set = (value: string | null) => transaction(async db => {
    await attestAuthorityActor(db, Number(admin.id))
    await db.execute(sql`UPDATE sites SET frontend_url = ${value} WHERE id = ${raw.id}`)
  }, true)
  await set('http://localhost:3000')
  await set('http://localhost:3000') // sin cambio: sin evento
  await set('https://www.illapa.example')
  await set(null)
  const state = (frontend_url: string | null) => ({ id: raw.id, site_id: raw.id, site_key: scratch, frontend_url })
  const recorded = await events(raw.id)
  assert.deepEqual(recorded.map(plain), [
    { actor_id: admin.id, entity: 'sites', operation: 'UPDATE', before_data: state(null), after_data: state('http://localhost:3000') },
    { actor_id: admin.id, entity: 'sites', operation: 'UPDATE', before_data: state('http://localhost:3000'), after_data: state('https://www.illapa.example') },
    { actor_id: admin.id, entity: 'sites', operation: 'UPDATE', before_data: state('https://www.illapa.example'), after_data: state(null) },
  ])
  // El alta con URL también exige actor y queda auditada.
  const inserted = await transaction(async db => {
    await attestAuthorityActor(db, Number(admin.id))
    return (await db.execute<{ id: number }>(sql`INSERT INTO sites (site_id, name, primary_locale, market, status, frontend_url, updated_at, created_at)
      VALUES (${scratch + '-c'}, 'HU-00 SQL', 'es', 'global', 'draft', 'http://127.0.0.1:3000', now(), now()) RETURNING id`)).rows[0].id
  }, true)
  assert.deepEqual((await events(inserted)).map(plain), [{ actor_id: admin.id, entity: 'sites', operation: 'INSERT', before_data: null,
    after_data: { id: inserted, site_id: inserted, site_key: scratch + '-c', frontend_url: 'http://127.0.0.1:3000' } }])
  // La base solo admite un origen, aunque lo escriba un actor atestiguado.
  for (const value of ['localhost:3000', 'http://localhost:3000/es/', 'https://a:b@www.illapa.example', 'https://www.illapa.example?a=1', 'ftp://www.illapa.example', 'https://' + 'a'.repeat(300) + '.example']) {
    await assert.rejects(transaction(async db => {
      await attestAuthorityActor(db, Number(admin.id))
      await db.execute(sql`UPDATE sites SET frontend_url = ${value} WHERE id = ${raw.id}`)
    }), (error: unknown) => pgCode(error) === '23514', value)
  }
  // El evento no se puede alterar, borrar ni fabricar.
  await assert.rejects(payload.db.pool.query('UPDATE authorization_events SET after_data = NULL WHERE id = $1', [recorded[0].id]), blocked)
  await assert.rejects(payload.db.pool.query('DELETE FROM authorization_events WHERE id = $1', [recorded[0].id]), blocked)
  await assert.rejects(payload.db.pool.query('TRUNCATE authorization_events'), blocked)
  await assert.rejects(payload.db.pool.query(`INSERT INTO authorization_events (actor_id, entity, operation, after_data)
    VALUES ($1, 'sites', 'UPDATE', '{}')`, [admin.id]), blocked)
  assert.deepEqual(await events(raw.id), recorded)
  console.log('HU-00: columna opcional, actor atestiguado con sites.manage y auditoría inmutable en PostgreSQL: correcto')
} finally {
  await payload.destroy()
}
