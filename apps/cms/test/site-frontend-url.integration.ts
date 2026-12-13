/** HU-00 (RF-03, RF-03b) · Registrar la web de un sitio.
 *
 * Se ejecuta como `illapa_app` sobre una base desechable ya migrada, sin
 * servidor del CMS: las webs son servidores HTTP locales que levanta la prueba.
 *   DATABASE_URL=postgresql://illapa_app:…/illapa_ter45_test pnpm --filter @illapa/cms test:site-frontend
 * Solo datos sintéticos.
 */
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { sql } from '@payloadcms/db-postgres'
import { APIError, ValidationError, createLocalReq, getPayload, type Payload, type TypedUser } from 'payload'
import config from '../src/payload.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'
import { attestAuthorityActor } from '../src/operations/identityAttestation'
import { readAccessAudit } from '../src/admin/users/authorityRead'
import { lockAuthority } from '../src/editorial/authority'

const database = new URL(process.env.DATABASE_URL ?? '')
assert.equal(decodeURIComponent(database.username), 'illapa_app', 'se ejecuta con el rol de ejecución del CMS')
assert.match(database.pathname, /^\/illapa_(?:ter45_test|disposable_[a-f0-9]{32})$/, 'requiere una base desechable')

const payload = await getPayload({ config })
// Conexiones que Payload retiene desde el arranque (su vigilancia de reconexión): nunca vuelven al pool.
const reservedConnections = payload.db.pool.totalCount - payload.db.pool.idleCount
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
}>(`SELECT e.id::text, e.actor_id, e.entity, e.operation, e.before_data, e.after_data FROM authorization_events e
  WHERE e.entity = 'sites' AND COALESCE(e.after_data->>'id', e.before_data->>'id') = $1 ORDER BY e.id`, [String(site)])).rows

// Webs de prueba en puertos libres de la interfaz local (http solo se admite ahí).
const servers: Server[] = []
type Handler = Parameters<typeof createServer>[1] & {}
async function frontend(handler: Handler) {
  const requests: string[] = []
  const server = createServer((request, response) => {
    requests.push(request.url ?? '')
    void handler(request, response)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  servers.push(server)
  const close = () => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()) })
  return { origin: 'http://127.0.0.1:' + (server.address() as AddressInfo).port, requests, close }
}
const identity = (siteIds: readonly string[]) => ({ kind: 'illapa-frontend', version: 1,
  sites: siteIds.map(siteId => ({ siteId, basePath: siteId.endsWith('-en') ? '/' : `/${siteId.split('-').at(-1)}/` })) })
const json = (value: unknown): Handler => (_request, response) => {
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(JSON.stringify(value))
}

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
  const { admin, member, sites } = await fixtures(payload)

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
  const state = (frontend_url: string | null, frontend_base_path: string | null = null) => ({ id: raw.id, site_id: raw.id, site_key: scratch, frontend_url, frontend_base_path })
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
    after_data: { id: inserted, site_id: inserted, site_key: scratch + '-c', frontend_url: 'http://127.0.0.1:3000', frontend_base_path: null } }])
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

  // ── HU-01 · Ruta base: columna opcional, solo con URL, con el patrón del contrato y auditada con la URL ──
  const { rows: [baseColumn] } = await payload.db.pool.query(`SELECT is_nullable, data_type FROM information_schema.columns
    WHERE table_name = 'sites' AND column_name = 'frontend_base_path'`)
  assert.deepEqual(baseColumn, { is_nullable: 'YES', data_type: 'character varying' })
  const { rows: [audit] } = await payload.db.pool.query<{ prosecdef: boolean; proconfig: string[] | null; executable: boolean }>(`SELECT prosecdef, proconfig,
    has_function_privilege('illapa_app', oid, 'EXECUTE') AS executable FROM pg_proc WHERE proname = 'illapa_site_frontend_url_audit'`)
  assert.deepEqual(audit, { prosecdef: true, proconfig: ['search_path=pg_catalog, public, pg_temp'], executable: false })
  const setBoth = (url: string | null, basePath: string | null, actor: TypedUser = admin) => transaction(async db => {
    await attestAuthorityActor(db, Number(actor.id))
    await db.execute(sql`UPDATE sites SET frontend_url = ${url}, frontend_base_path = ${basePath} WHERE id = ${raw.id}`)
  }, true)
  const baseBefore = (await events(raw.id)).length
  await setBoth('http://localhost:3000', '/es/')
  await setBoth('http://localhost:3000', '/es/') // sin cambio: sin evento
  await setBoth('http://localhost:3000', '/') // solo cambia la ruta base: también se audita
  assert.deepEqual((await events(raw.id)).slice(baseBefore).map(plain), [
    { actor_id: admin.id, entity: 'sites', operation: 'UPDATE', before_data: state(null), after_data: state('http://localhost:3000', '/es/') },
    { actor_id: admin.id, entity: 'sites', operation: 'UPDATE', before_data: state('http://localhost:3000', '/es/'), after_data: state('http://localhost:3000', '/') },
  ])
  // La ruta base tampoco se cambia con la credencial de ejecución sola, ni con un actor sin el permiso.
  await assert.rejects(payload.db.pool.query(`UPDATE sites SET frontend_base_path = '/pt/' WHERE id = $1`, [raw.id]), blocked)
  await assert.rejects(setBoth('http://localhost:3000', '/pt/', member), blocked)
  // Solo el patrón del contrato, y nunca una ruta base sin URL.
  for (const value of ['es', '/es', 'es/', '/ES/', '//', '/es//', '/es/?a=1', '/../', 'https://www.illapa.example/', '/' + 'a'.repeat(240) + '/']) {
    await assert.rejects(setBoth('http://localhost:3000', value), (error: unknown) => pgCode(error) === '23514', value)
  }
  await assert.rejects(setBoth(null, '/'), (error: unknown) => pgCode(error) === '23514')
  await assert.rejects(set(null), (error: unknown) => pgCode(error) === '23514', 'vaciar la URL exige vaciar la ruta base')
  await setBoth('http://localhost:3000', '/mercados/peru/')
  await setBoth(null, null)
  assert.deepEqual((await events(raw.id)).slice(baseBefore + 2).map(plain), [
    { actor_id: admin.id, entity: 'sites', operation: 'UPDATE', before_data: state('http://localhost:3000', '/'), after_data: state('http://localhost:3000', '/mercados/peru/') },
    { actor_id: admin.id, entity: 'sites', operation: 'UPDATE', before_data: state('http://localhost:3000', '/mercados/peru/'), after_data: state(null) },
  ])
  const insertedWithBase = await transaction(async db => {
    await attestAuthorityActor(db, Number(admin.id))
    return (await db.execute<{ id: number }>(sql`INSERT INTO sites (site_id, name, primary_locale, market, status, frontend_url, frontend_base_path, updated_at, created_at)
      VALUES (${scratch + '-d'}, 'HU-01 SQL', 'es', 'global', 'draft', 'http://127.0.0.1:3000', '/es/', now(), now()) RETURNING id`)).rows[0].id
  }, true)
  assert.deepEqual((await events(insertedWithBase)).map(plain), [{ actor_id: admin.id, entity: 'sites', operation: 'INSERT', before_data: null,
    after_data: { id: insertedWithBase, site_id: insertedWithBase, site_key: scratch + '-d', frontend_url: 'http://127.0.0.1:3000', frontend_base_path: '/es/' } }])
  console.log('HU-01: ruta base opcional, solo con URL, con el patrón del contrato y auditada junto a la URL: correcto')

  // ── Ficha del sitio: la web se comprueba al guardar ──
  const [en, es, pt] = sites
  const save = (id: number, data: Record<string, unknown>, user: TypedUser | null = admin, overrideAccess = false) =>
    payload.update({ collection: 'sites', id, data, user: user ?? undefined, overrideAccess, depth: 0 })
  const storedUrl = async (id: number) => (await payload.db.pool.query<{ frontend_url: string | null }>(
    'SELECT frontend_url FROM sites WHERE id = $1', [id])).rows[0]?.frontend_url
  const storedBase = async (id: number) => (await payload.db.pool.query<{ frontend_base_path: string | null }>(
    'SELECT frontend_base_path FROM sites WHERE id = $1', [id])).rows[0]?.frontend_base_path
  const basePaths: Record<string, string> = { 'illapa-en': '/', 'illapa-es': '/es/', 'illapa-pt': '/pt/' }
  const rejected = (pattern: RegExp) => (error: unknown) => error instanceof ValidationError && error.status === 400 &&
    error.data.errors.length === 1 && error.data.errors[0].path === 'frontendUrl' && pattern.test(error.data.errors[0].message)
  const denied = (error: unknown) => error instanceof APIError && error.status === 403
  // Estado inicial conocido aunque la base se reutilice: vaciar no consulta ninguna web.
  for (const site of sites) if (await storedUrl(site.id)) await save(site.id, { frontendUrl: null })

  const web = await frontend(json(identity(markets.map(([siteId]) => siteId))))
  // Se guarda una URL válida para los tres sitios, que comparten un mismo frontend.
  for (const site of sites) {
    const before = (await events(site.id)).length
    const saved = await save(site.id, { frontendUrl: ` ${web.origin.toUpperCase()}/ ` })
    assert.equal(saved.frontendUrl, web.origin, 'se guarda el origen normalizado')
    assert.equal(await storedUrl(site.id), web.origin)
    // HU-01: la ruta base que la web declara para este sitio se guarda con la URL.
    assert.equal(saved.frontendBasePath, basePaths[site.siteId])
    assert.equal(await storedBase(site.id), basePaths[site.siteId])
    const [event, ...extra] = (await events(site.id)).slice(before)
    assert.deepEqual(extra, [])
    assert.deepEqual(plain(event), { actor_id: admin.id, entity: 'sites', operation: 'UPDATE',
      before_data: { id: site.id, site_id: site.id, site_key: site.siteId, frontend_url: null, frontend_base_path: null },
      after_data: { id: site.id, site_id: site.id, site_key: site.siteId, frontend_url: web.origin, frontend_base_path: basePaths[site.siteId] } })
  }
  assert.deepEqual(new Set(web.requests), new Set(['/api/identity/']))
  assert.equal(web.requests.length, 3)

  // Rechazos: la URL guardada y la auditoría no cambian.
  const onlyEnglish = await frontend(json(identity(['illapa-en'])))
  const foreign = await frontend((_request, response) => { response.writeHead(200, { 'content-type': 'text/html' }); response.end('<html>otra web</html>') })
  const redirecting = await frontend((_request, response) => { response.writeHead(308, { location: web.origin + '/api/identity/' }); response.end() })
  const down = await frontend(json(identity(['illapa-es'])))
  await down.close()
  const audited = (await events(es.id)).length
  const consulted = web.requests.length
  for (const [frontendUrl, message] of [
    [down.origin, /no responde/],
    [foreign.origin, /no es un frontend de Illapa/],
    [redirecting.origin, /no es un frontend de Illapa/],
    [onlyEnglish.origin, /no declara servir el sitio «illapa-es»/],
    ['http://www.illapa.example', /https/],
    [web.origin + '/es/', /solo el origen/],
    ['https://usuario:clave@www.illapa.example', /solo el origen/],
    ['https://192.168.1.10', /direcciones IP/],
  ] as const) {
    await assert.rejects(save(es.id, { frontendUrl }), rejected(message), frontendUrl)
    await assert.rejects(save(es.id, { name: 'No debe guardarse', frontendUrl }), rejected(message), frontendUrl)
  }
  assert.equal(await storedUrl(es.id), web.origin)
  assert.equal(await storedBase(es.id), '/es/')
  assert.equal((await payload.findByID({ collection: 'sites', id: es.id, depth: 0 })).name, es.name)
  assert.equal((await events(es.id)).length, audited)
  assert.equal(web.requests.length, consulted, 'una redirección no se sigue')
  // El mismo frontend sí sirve al sitio que declara.
  assert.equal((await save(en.id, { frontendUrl: onlyEnglish.origin })).frontendUrl, onlyEnglish.origin)

  // HU-01 · La ruta base nunca se toma del cliente: ni sola, ni con la misma URL, ni con una URL nueva.
  const baseEvents = (await events(pt.id)).length
  const baseRequests = web.requests.length
  assert.equal((await save(pt.id, { frontendBasePath: '/es/' })).frontendBasePath, '/pt/')
  assert.equal((await save(pt.id, { frontendUrl: web.origin, frontendBasePath: '/es/' })).frontendBasePath, '/pt/')
  assert.equal((await save(pt.id, { frontendBasePath: null })).frontendBasePath, '/pt/')
  assert.equal(await storedBase(pt.id), '/pt/')
  assert.equal((await events(pt.id)).length, baseEvents, 'sin cambio no hay evento')
  assert.equal(web.requests.length, baseRequests, 'ni se consulta la web')
  // Otro despliegue sirve el mismo sitio en la raíz: al cambiar la URL cambia la ruta base, la declarada por esa web.
  const rooted = await frontend(json({ kind: 'illapa-frontend', version: 1, sites: [{ siteId: 'illapa-pt', basePath: '/' }] }))
  const moved = await save(pt.id, { frontendUrl: rooted.origin, frontendBasePath: '/pt/' })
  assert.deepEqual([moved.frontendUrl, moved.frontendBasePath], [rooted.origin, '/'])
  assert.deepEqual(plain((await events(pt.id)).at(-1)!), { actor_id: admin.id, entity: 'sites', operation: 'UPDATE',
    before_data: { id: pt.id, site_id: pt.id, site_key: 'illapa-pt', frontend_url: web.origin, frontend_base_path: '/pt/' },
    after_data: { id: pt.id, site_id: pt.id, site_key: 'illapa-pt', frontend_url: rooted.origin, frontend_base_path: '/' } })
  await save(pt.id, { frontendUrl: web.origin })
  assert.equal(await storedBase(pt.id), '/pt/')

  // HU-01 · Un sitio registrado antes de este cambio tiene URL sin ruta base. Al
  // guardar la misma URL se vuelve a comprobar la web y la ruta base queda guardada y auditada.
  const forget = (id: number) => transaction(async db => {
    await attestAuthorityActor(db, Number(admin.id))
    await db.execute(sql`UPDATE sites SET frontend_base_path = NULL WHERE id = ${id}`)
  }, true)
  await forget(pt.id)
  assert.equal(await storedBase(pt.id), null)
  // Los demás datos se guardan sin comprobar nada mientras la URL no vaya en los datos.
  const legacyRequests = web.requests.length
  assert.equal((await save(pt.id, { name: 'Illapa PT (anterior a HU-01)' })).frontendBasePath ?? null, null)
  assert.equal(web.requests.length, legacyRequests)
  // Sin sesión (provisión de confianza) la misma URL sigue sin ser un cambio: no se comprueba ni se escribe ruta base.
  assert.equal((await save(pt.id, { frontendUrl: web.origin, frontendBasePath: '/pt/' }, null, true)).frontendBasePath ?? null, null)
  // Sin sites.manage no se consulta la web.
  await assert.rejects(save(pt.id, { frontendUrl: web.origin }, member), denied)
  assert.equal(web.requests.length, legacyRequests)
  assert.equal(await storedBase(pt.id), null)
  const legacyEvents = (await events(pt.id)).length
  const reverified = await save(pt.id, { name: pt.name, frontendUrl: web.origin })
  assert.deepEqual([reverified.frontendUrl, reverified.frontendBasePath], [web.origin, '/pt/'])
  assert.equal(web.requests.length, legacyRequests + 1, 'la misma URL sin ruta base vuelve a comprobarse')
  assert.deepEqual((await events(pt.id)).slice(legacyEvents).map(plain), [{ actor_id: admin.id, entity: 'sites', operation: 'UPDATE',
    before_data: { id: pt.id, site_id: pt.id, site_key: 'illapa-pt', frontend_url: web.origin, frontend_base_path: null },
    after_data: { id: pt.id, site_id: pt.id, site_key: 'illapa-pt', frontend_url: web.origin, frontend_base_path: '/pt/' } }])
  // Con la web caída, esa nueva comprobación falla con el motivo y no cambia nada; vaciar sigue siendo posible.
  const gone = await frontend(json(identity(['illapa-pt'])))
  await save(pt.id, { frontendUrl: gone.origin })
  await forget(pt.id)
  await gone.close()
  await assert.rejects(save(pt.id, { frontendUrl: gone.origin }), rejected(/no responde/))
  assert.deepEqual([await storedUrl(pt.id), await storedBase(pt.id)], [gone.origin, null])
  const cleared = await save(pt.id, { frontendUrl: null })
  assert.deepEqual([cleared.frontendUrl, cleared.frontendBasePath ?? null], [null, null])
  await save(pt.id, { frontendUrl: web.origin })
  assert.equal(await storedBase(pt.id), '/pt/')
  console.log('HU-01: la ruta base se guarda con la URL, no se toma del cliente y los sitios anteriores se vuelven a comprobar: correcto')

  // Sin sites.manage ni se guarda ni se consulta la web; tampoco sin sesión, aunque se omita el control de acceso.
  const before = { web: web.requests.length, other: onlyEnglish.requests.length }
  await assert.rejects(save(pt.id, { frontendUrl: onlyEnglish.origin }, member), denied)
  await assert.rejects(save(pt.id, { frontendUrl: onlyEnglish.origin }, member, true), denied)
  await assert.rejects(save(pt.id, { frontendUrl: onlyEnglish.origin }, null, true), (error: unknown) => error instanceof APIError && error.status === 400 && /comprobar la web/.test(error.message))
  // Reenviar la misma URL sin sesión (provisión de confianza) no es un cambio.
  assert.equal((await save(pt.id, { frontendUrl: web.origin + '/' }, null, true)).frontendUrl, web.origin)
  await assert.rejects(save(pt.id, { frontendUrl: null }, member, true), denied)
  await assert.rejects(save(pt.id, { frontendUrl: null }, null, true), denied)
  assert.deepEqual({ web: web.requests.length, other: onlyEnglish.requests.length }, before)
  assert.equal(await storedUrl(pt.id), web.origin)

  // La edición masiva no cambia la URL: no hay una web que comprobar por cada sitio.
  await assert.rejects(payload.update({ collection: 'sites', where: { siteId: { in: markets.map(([siteId]) => siteId) } },
    data: { frontendUrl: web.origin }, user: admin, overrideAccess: false }), (error: unknown) => error instanceof APIError && error.status === 400 && /edición masiva/.test(error.message))

  // Con la web caída se pueden editar otros datos (el formulario reenvía la misma URL) y vaciar la URL.
  const temporary = await frontend(json(identity(['illapa-es'])))
  await save(es.id, { frontendUrl: temporary.origin })
  await temporary.close()
  const eventsBefore = (await events(es.id)).length
  assert.equal((await save(es.id, { name: 'Illapa ES (web caída)' })).name, 'Illapa ES (web caída)')
  assert.equal((await save(es.id, { name: es.name, frontendUrl: temporary.origin + '/' })).frontendUrl, temporary.origin)
  assert.equal((await events(es.id)).length, eventsBefore, 'sin cambio de URL no hay evento')
  assert.equal((await save(es.id, { frontendUrl: '' })).frontendUrl, null)
  assert.equal(await storedUrl(es.id), null)
  assert.equal(await storedBase(es.id), null, 'al vaciar la URL se vacía la ruta base')
  assert.deepEqual(plain((await events(es.id)).at(-1)!), { actor_id: admin.id, entity: 'sites', operation: 'UPDATE',
    before_data: { id: es.id, site_id: es.id, site_key: 'illapa-es', frontend_url: temporary.origin, frontend_base_path: '/es/' },
    after_data: { id: es.id, site_id: es.id, site_key: 'illapa-es', frontend_url: null, frontend_base_path: null } })

  // El alta con URL se comprueba igual y queda auditada; si la web no declara el sitio, no se crea.
  const fresh = `hu00-alta-${stamp}`
  const declaring = await frontend(json(identity([fresh])))
  const newSite = (frontendUrl: string, siteId = fresh) => payload.create({ collection: 'sites', user: admin, overrideAccess: false,
    data: { siteId, name: 'HU-00 alta', primaryLocale: 'es', market: 'global', status: 'draft', frontendUrl } })
  await assert.rejects(newSite(web.origin), rejected(/no declara servir/))
  await assert.rejects(newSite(down.origin), rejected(/no responde/))
  assert.equal((await payload.find({ collection: 'sites', where: { siteId: { equals: fresh } }, depth: 0 })).totalDocs, 0)
  const created = await newSite(declaring.origin)
  assert.equal(created.frontendUrl, declaring.origin)
  assert.equal(created.frontendBasePath, `/${stamp}/`)
  assert.deepEqual((await events(created.id)).map(plain), [{ actor_id: admin.id, entity: 'sites', operation: 'INSERT', before_data: null,
    after_data: { id: created.id, site_id: created.id, site_key: fresh, frontend_url: declaring.origin, frontend_base_path: `/${stamp}/` } }])

  // La fila guard de autoridad no queda bloqueada mientras se consulta la web:
  // otra sesión puede tomarla en exclusiva durante la petición al frontend.
  const guard: { free?: boolean; error?: string } = {}
  const probing = await frontend(async (request, response) => {
    const client = await payload.db.pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT id FROM illapa_authority_guard WHERE id = 1 FOR UPDATE NOWAIT')
      guard.free = true
    } catch (error) {
      guard.free = false
      guard.error = String(Reflect.get(error as object, 'code'))
    } finally {
      await client.query('ROLLBACK').catch(() => {})
      client.release()
    }
    json(identity(['illapa-es']))(request, response)
  })
  assert.equal((await save(es.id, { frontendUrl: probing.origin })).frontendUrl, probing.origin)
  assert.deepEqual(guard, { free: true }, 'la consulta a la web no debe retener illapa_authority_guard')
  // Control: dentro de la transacción de la escritura la fila sí queda retenida hasta el final.
  await transaction(async db => {
    await db.execute(sql`UPDATE illapa_authority_guard SET revision = revision + 1 WHERE id = 1`)
    const client = await payload.db.pool.connect()
    try {
      await assert.rejects(client.query('SELECT id FROM illapa_authority_guard WHERE id = 1 FOR UPDATE NOWAIT'),
        (error: unknown) => Reflect.get(error as object, 'code') === '55P03')
    } finally { client.release() }
  })

  // Si la petición ya retiene la fila guard en su propia transacción, la lectura
  // previa (otra transacción) no puede obtenerla: responde con un error acotado
  // en lugar de esperarse a sí misma para siempre, y no consulta la web.
  const holding = await createLocalReq({ user: admin }, payload)
  const heldTransaction = await payload.db.beginTransaction()
  assert.ok(heldTransaction != null)
  holding.transactionID = heldTransaction
  try {
    await lockAuthority(holding)
    const consultedBefore = web.requests.length
    const started = Date.now()
    await assert.rejects(payload.update({ collection: 'sites', id: es.id, data: { frontendUrl: web.origin }, req: holding, overrideAccess: false, depth: 0 }),
      (error: unknown) => error instanceof APIError && error.status === 503 && /autorización está ocupada/.test(error.message))
    const waited = Date.now() - started
    assert.ok(waited >= 2000 && waited < 10000, `la espera queda acotada (${waited} ms)`)
    assert.equal(web.requests.length, consultedBefore)
  } finally {
    await payload.db.rollbackTransaction(heldTransaction)
  }
  assert.equal(await storedUrl(es.id), probing.origin)
  // La transacción separada no deja el límite de espera en la conexión que devuelve al pool.
  // `pool.query` tomaría una conexión cualquiera: se retienen a la vez todas las del pool
  // (entrega primero las libres y no llega a abrir ninguna) y se consulta el ajuste en cada
  // una. Que el límite estuvo vigente dentro de la transacción lo demuestra la espera acotada.
  const pool = payload.db.pool
  const busy = () => pool.totalCount - pool.idleCount
  // Payload no espera al ROLLBACK de sus transacciones: esas conexiones vuelven al pool poco después.
  for (let attempt = 0; attempt < 100 && busy() !== reservedConnections; attempt++) await new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(busy(), reservedConnections, 'todas las conexiones usadas por la prueba han vuelto al pool')
  const open = pool.totalCount
  assert.ok(pool.idleCount >= 1)
  // allSettled: si una conexión falla, las ya obtenidas se devuelven igualmente al pool.
  const taken = await Promise.allSettled(Array.from({ length: pool.idleCount }, () => pool.connect()))
  const held = taken.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
  try {
    const failed = taken.find(result => result.status === 'rejected')
    if (failed) throw failed.reason
    assert.equal(pool.totalCount, open, 'no se abrió ninguna conexión nueva: son las mismas que usó la escritura')
    assert.deepEqual(await Promise.all(held.map(async client => (await client.query<{ lock_timeout: string }>('SHOW lock_timeout')).rows[0].lock_timeout)),
      held.map(() => '0'))
  } finally { for (const client of held) client.release() }

  // Un sitio no se duplica (su identificador es único e inmutable): la copia no
  // arrastra la URL ni llega a la comprobación de la web.
  const sitesBefore = (await payload.count({ collection: 'sites' })).totalDocs
  const consultedByCopy = onlyEnglish.requests.length
  await assert.rejects(payload.duplicate({ collection: 'sites', id: en.id, user: admin, overrideAccess: false, depth: 0 }),
    (error: unknown) => error instanceof APIError && error.status === 400 && /cannot be duplicated/.test(error.message))
  assert.equal((await payload.count({ collection: 'sites' })).totalDocs, sitesBefore)
  assert.equal(onlyEnglish.requests.length, consultedByCopy)
  assert.equal(payload.collections.sites.config.disableDuplicate, true)

  // Lo guardado no se puede alterar por fuera del CMS, ni su evento.
  // (HU-01: vaciar solo la URL choca antes con la restricción «sin URL no hay ruta base».)
  await assert.rejects(payload.db.pool.query('UPDATE sites SET frontend_url = NULL WHERE id = $1', [es.id]), (error: unknown) => pgCode(error) === '23514')
  await assert.rejects(payload.db.pool.query('UPDATE sites SET frontend_url = NULL, frontend_base_path = NULL WHERE id = $1', [es.id]), blocked)
  await assert.rejects(payload.db.pool.query(`UPDATE sites SET frontend_base_path = '/' WHERE id = $1`, [es.id]), blocked)
  assert.deepEqual([await storedUrl(es.id), await storedBase(es.id)], [probing.origin, '/es/'])
  const last = (await events(es.id)).at(-1)!
  await assert.rejects(payload.db.pool.query('UPDATE authorization_events SET after_data = before_data WHERE id = $1', [last.id]), blocked)
  await assert.rejects(payload.db.pool.query('DELETE FROM authorization_events WHERE id = $1', [last.id]), blocked)
  assert.deepEqual((await events(es.id)).at(-1), last)
  console.log('HU-00: URL guardada para illapa-en, illapa-es e illapa-pt; rechazos por web caída, respuesta ajena, siteId distinto y formato; sin bloqueo de autoridad durante la consulta: correcto')

  // ── Pantalla de auditoría: quién, cuándo, sitio, URL anterior y nueva ──
  const auditReq = await createLocalReq({ user: admin }, payload)
  const shown = (await readAccessAudit(auditReq, null, null, false)).events.filter(event => event.entity === 'sites')
  const view = (id: string) => {
    const event = shown.find(candidate => candidate.id === id)
    assert.ok(event, 'el cambio aparece en la auditoría')
    assert.ok(Math.abs(Date.now() - new Date(event.occurred_at).getTime()) < 10 * 60 * 1000, 'la fecha es la del cambio')
    return { actor_email: event.actor_email, operation: event.operation, record_id: event.record_id, site_id: event.site_id, site_name: event.site_name,
      site_key: event.site_key, previous_frontend_url: event.previous_frontend_url, frontend_url: event.frontend_url, target_id: event.target_id,
      previous_frontend_base_path: event.previous_frontend_base_path, frontend_base_path: event.frontend_base_path }
  }
  assert.deepEqual(view(last.id), { actor_email: admin.email, operation: 'UPDATE', record_id: String(es.id), site_id: es.id, site_name: es.name,
    site_key: 'illapa-es', previous_frontend_url: null, frontend_url: probing.origin, target_id: null,
    previous_frontend_base_path: null, frontend_base_path: '/es/' })
  const [creation] = await events(created.id)
  assert.deepEqual(view(creation.id), { actor_email: admin.email, operation: 'INSERT', record_id: String(created.id), site_id: created.id, site_name: 'HU-00 alta',
    site_key: fresh, previous_frontend_url: null, frontend_url: declaring.origin, target_id: null,
    previous_frontend_base_path: null, frontend_base_path: `/${stamp}/` })
  const [first] = (await events(pt.id)).slice(-1)
  assert.deepEqual(view(first.id), { actor_email: admin.email, operation: 'UPDATE', record_id: String(pt.id), site_id: pt.id, site_name: pt.name,
    site_key: 'illapa-pt', previous_frontend_url: null, frontend_url: web.origin, target_id: null,
    previous_frontend_base_path: null, frontend_base_path: '/pt/' })
  // HU-01: la nueva comprobación de un sitio anterior muestra la misma URL y la ruta base que ganó.
  const reverification = (await events(pt.id)).find(event => event.before_data?.frontend_url === web.origin && event.before_data?.frontend_base_path === null && event.after_data?.frontend_base_path === '/pt/')
  assert.ok(reverification)
  assert.deepEqual(view(reverification.id), { actor_email: admin.email, operation: 'UPDATE', record_id: String(pt.id), site_id: pt.id, site_name: pt.name,
    site_key: 'illapa-pt', previous_frontend_url: web.origin, frontend_url: web.origin, target_id: null, previous_frontend_base_path: null, frontend_base_path: '/pt/' })
  // Los demás eventos no llevan URL; el historial de una cuenta no incluye cambios de sitios.
  const others = (await readAccessAudit(auditReq, null, null, false)).events.filter(event => event.entity !== 'sites')
  assert.ok(others.length > 0 && others.every(event => event.frontend_url === null && event.previous_frontend_url === null && event.site_key === null &&
    event.frontend_base_path === null && event.previous_frontend_base_path === null))
  assert.ok((await readAccessAudit(auditReq, Number(admin.id), null, false)).events.every(event => event.entity !== 'sites'))
  // Sin audit.read no se ve nada.
  assert.deepEqual((await readAccessAudit(await createLocalReq({ user: member }, payload), null, null, false)).events, [])
  console.log('HU-00, HU-01: el cambio aparece en la auditoría con actor, fecha, sitio, URL y ruta base anteriores y nuevas: correcto')
} finally {
  await Promise.all(servers.map(server => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) })))
  await payload.destroy()
}
