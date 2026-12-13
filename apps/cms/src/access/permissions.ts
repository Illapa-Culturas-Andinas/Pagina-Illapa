import { sql } from '@payloadcms/db-postgres'
import { APIError, type PayloadRequest } from 'payload'
import { cache } from 'react'
import { accessibleSites, activeSiteKey } from '../editorial/activeSite.ts'
import { currentActor, lockAuthority, requireEditorialIdentity, transactionDB } from '../editorial/authority.ts'
import type { GlobalCapability, SiteCapability, pageCapabilities } from './capabilities.ts'

type AuthorityDB = Awaited<ReturnType<typeof transactionDB>>

// Payload evaluates all collection permissions concurrently to render the
// admin shell. Serialize standalone reads per request to bound its pool use.
const pendingReads = new WeakMap<PayloadRequest, Promise<void>>()

/** Existing writers retain the guard until commit. Standalone reads use a shared
 * lock on the same row and a private transaction. Every check queries live data. */
export async function readAuthority<T>(req: PayloadRequest, read: (db: AuthorityDB, id: number) => Promise<T>): Promise<T> {
  const actor = requireEditorialIdentity(req)
  const existing = await req.transactionID
  if (existing != null && req.payload.db.sessions?.[existing]) return read(await lockAuthority(req), actor)
  const result = (pendingReads.get(req) ?? Promise.resolve()).then(() => readUnderGuard(req, actor, read))
  pendingReads.set(req, result.then(() => {}, () => {}))
  return result
}

async function readUnderGuard<T>(req: PayloadRequest, actor: number, read: (db: AuthorityDB, id: number) => Promise<T>, lockTimeoutMs?: number): Promise<T> {
  const transaction = await req.payload.db.beginTransaction({ isolationLevel: 'read committed' })
  if (transaction == null) throw new APIError('Se requiere una transacción de autorización', 503)
  const local = Object.create(req, { transactionID: { value: transaction } }) as PayloadRequest
  try {
    const db = await transactionDB(local)
    // Local a esta transacción (`is_local`): la conexión vuelve al pool sin límite de espera.
    if (lockTimeoutMs !== undefined) await db.execute(sql`SELECT set_config('lock_timeout', ${`${lockTimeoutMs}ms`}, true)`)
    await db.execute(sql`SELECT id FROM illapa_authority_guard WHERE id = 1 FOR SHARE`)
    const result = await read(db, actor)
    await req.payload.db.commitTransaction(transaction)
    return result
  } catch (error) {
    await req.payload.db.rollbackTransaction(transaction)
    throw error
  }
}

/** HU-00: una lectura de autoridad en su propia transacción breve aunque la
 * petición ya tenga una abierta. Es una comprobación previa para trabajo lento
 * (consultar una web) que no debe retener `illapa_authority_guard`: la decisión
 * se revalida después dentro de la transacción de la escritura.
 *
 * Si la propia petición (u otra escritura larga) ya retiene la fila guard, esta
 * transacción no puede obtenerla: esperaría a quien la espera a ella. La espera
 * se limita a `detachedLockTimeoutMs` y se responde 503 en lugar de colgarse. */
export async function readAuthorityDetached<T>(req: PayloadRequest, read: (db: AuthorityDB, id: number) => Promise<T>): Promise<T> {
  try {
    return await readUnderGuard(req, requireEditorialIdentity(req), read, detachedLockTimeoutMs)
  } catch (error) {
    if (!lockNotAvailable(error)) throw error
    throw new APIError('La autorización está ocupada por otra operación y no se pudo comprobar el permiso a tiempo. Vuelva a intentarlo en unos segundos; si el cambio forma parte de otra operación en curso, hágalo por separado.', 503)
  }
}
const detachedLockTimeoutMs = 3000
/** `lock_not_available`; Drizzle envuelve el error de PostgreSQL en `cause`. */
const lockNotAvailable = (error: unknown): boolean => typeof error === 'object' && error !== null &&
  (Reflect.get(error, 'code') === '55P03' || lockNotAvailable(Reflect.get(error, 'cause')))

/** React scopes this memo to the current server render. Outside React, every
 * invocation runs the query, including Local API callers reusing a req object. */
export function requestAuthorityRead<T>(read: (req: PayloadRequest, actor: number) => Promise<T>) {
  const duringRender = cache(read)
  return (req: PayloadRequest) => {
    const actor = requireEditorialIdentity(req)
    return req.transactionID != null ? read(req, actor) : duringRender(req, actor)
  }
}

const readGlobals = requestAuthorityRead((req, actor) => readAuthority(req, async db => {
  const { rows } = await db.execute<{ capability: GlobalCapability }>(sql`SELECT illapa_global_capabilities(${actor}) AS capability`)
  return rows.map(row => row.capability)
}))

export async function globalCapabilities(req: PayloadRequest): Promise<GlobalCapability[]> {
  if (!req.user || req.user.collection !== 'users') return []
  return readGlobals(req)
}

export async function hasGlobalCapability(req: PayloadRequest, capability: GlobalCapability): Promise<boolean> {
  return (await globalCapabilities(req)).includes(capability)
}

export const globalAccess = (capability: GlobalCapability) => ({ req }: { req: PayloadRequest }) => hasGlobalCapability(req, capability)

export async function requireGlobalCapability(req: PayloadRequest, capability: GlobalCapability): Promise<number> {
  if (!await hasGlobalCapability(req, capability)) throw new APIError('Permiso global requerido', 403)
  return requireEditorialIdentity(req)
}

export async function userHasSiteCapability(db: AuthorityDB, user: number, site: number, capability: SiteCapability) {
  const { rows } = await db.execute<{ allowed: boolean }>(sql`SELECT illapa_has_site_capability(${user}, ${site}, ${capability}) AS allowed`)
  return rows[0]?.allowed === true
}

export const editorialUnavailable = () => new APIError('Recurso editorial no disponible.', 403)

export async function requireSiteCapability(req: PayloadRequest, siteId: number | string, capability: SiteCapability): Promise<number> {
  return readAuthority(req, async (db, id) => {
    const site = typeof siteId === 'number' ? siteId : (await db.execute<{ id: number }>(
      sql`SELECT id FROM sites WHERE site_id = ${siteId}`)).rows[0]?.id
    if (!site || !await userHasSiteCapability(db, id, site, capability)) throw editorialUnavailable()
    const preference = activeSiteKey(req.headers?.get('cookie'))
    if (preference) {
      const { rows } = await db.execute(sql`SELECT id FROM sites WHERE id = ${site} AND site_id = ${preference} AND status <> 'archived'`)
      if (!rows.length) throw new APIError('El documento pertenece a otro sitio que el sitio activo. Seleccione su sitio en la cabecera.', 409)
    }
    return id
  })
}

export async function siteScope(req: PayloadRequest, capability: SiteCapability, includeArchived = false) {
  if (!req.user || req.user.collection !== 'users') return []
  const preference = activeSiteKey(req.headers?.get('cookie'))
  return (await accessibleSites(req, includeArchived && !preference))
    .filter(site => (!preference || site.siteId === preference) && site.capabilities.includes(capability))
    .map(site => ({ id: site.id, site_id: site.siteId }))
}

export async function requireEditorialCapability(req: PayloadRequest, site: number, collection: string, action: keyof typeof pageCapabilities | 'read') {
  return readAuthority(req, async (db, id) => {
    if (!await userCanEditorial(db, id, site, collection, action)) throw editorialUnavailable()
    return id
  })
}

export async function userCanEditorial(db: AuthorityDB, user: number, site: number, collection: string, action: string) {
  const { rows } = await db.execute<{ allowed: boolean }>(sql`SELECT illapa_can_editorial(${user}, ${site}, ${collection}, ${action}) AS allowed`)
  return rows[0]?.allowed === true
}

export async function writeAuthority(req: PayloadRequest, capability: GlobalCapability) {
  const db = await lockAuthority(req)
  await requireGlobalCapability(req, capability)
  return { db, actor: await currentActor(req) }
}
