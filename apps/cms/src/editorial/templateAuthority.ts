import { APIError, type PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { lockAuthority, preauthenticate, requireEditorialIdentity, transactionDB } from './authority.ts'
import { readAuthority } from '../access/permissions.ts'
import type { GlobalCapability } from '../access/capabilities.ts'

/** TER-46/47 × TER-45 · Global authority over linked templates and promotions.
 *
 * Deny by default. Every template operation is global: a capability granted on a
 * site never grants authority over templates. The decision comes from the TER-45
 * catalog (`illapa_has_global_capability`, global grants plus the system
 * administrator), re-read under the authority lock in the same transaction as the
 * write, so a revocation or lockout committed before the decision is observed.
 *
 * Three separate functions (R2-4, migration 20261208_000000):
 *   templates.manage  author: create, edit, restore, derive, promote, submit
 *   templates.review  independent review: approve, reject, return
 *   templates.publish decide when an approved revision propagates to every site
 * Reading the module (structure, history, impact) needs any of them: whoever
 * reviews or publishes must see what they decide on without gaining edition.
 * PostgreSQL repeats the same mapping; `mvp-integration.test.mjs` keeps the
 * application, SQL, endpoints and navigation lists equal. */
export type TemplateAction = 'manage' | 'review' | 'publish' | 'promote'
export const templateCapability: Record<TemplateAction, GlobalCapability> = {
  manage: 'templates.manage', promote: 'templates.manage', review: 'templates.review', publish: 'templates.publish',
}
/** Every template capability: any of them opens the module read-only. */
export const templateCapabilities = ['templates.manage', 'templates.review', 'templates.publish'] as const satisfies readonly GlobalCapability[]

async function holds(db: { execute: (query: ReturnType<typeof sql>) => Promise<{ rows: Array<{ allowed: boolean }> }> }, actor: number, action: TemplateAction) {
  const capability = Object.hasOwn(templateCapability, action) ? templateCapability[action] : undefined
  if (!capability) return false
  const { rows } = await db.execute(sql`SELECT illapa_has_global_capability(${actor}, ${capability}) AS allowed`)
  return rows[0]?.allowed === true
}

/** Inside the caller's write transaction: locks, re-reads and decides. Returns the actor id. */
export async function requireTemplateAuthority(req: PayloadRequest, action: TemplateAction): Promise<number> {
  const actor = requireEditorialIdentity(req)
  await lockAuthority(req)
  const db = await transactionDB(req)
  if (!await holds(db, actor, action)) throw new APIError('Se requiere autoridad global sobre plantillas', 403)
  return actor
}

/** Read-only endpoints. With an action (sources for promotion: `promote`) the
 * same decision as the command; without one, any template capability (R2-4).
 * Re-read from the database without taking the write lock. */
export function readTemplateAuthority(req: PayloadRequest, action?: TemplateAction): Promise<number> {
  return withTemplateReadAuthority(req, (_db, actor) => Promise.resolve(actor), action)
}

export async function withTemplateReadAuthority<T>(req: PayloadRequest,
  read: (db: Awaited<ReturnType<typeof transactionDB>>, actor: number) => Promise<T>, action?: TemplateAction): Promise<T> {
  await preauthenticate(req)
  return readAuthority(req, async (db, actor) => {
    const allowed = action ? await holds(db, actor, action)
      : (await abilities(db as unknown as Reader, actor)).some(Boolean)
    if (!allowed) throw new APIError('Se requiere autoridad global sobre plantillas', 403)
    return read(db, actor)
  })
}

type Reader = { execute: (query: ReturnType<typeof sql>) => Promise<{ rows: Array<Record<string, unknown>> }> }
const abilities = async (db: Reader, actor: number) => {
  const { rows: [row] } = await db.execute(sql`SELECT ${sql.join(templateCapabilities.map((value, at) => sql`illapa_has_global_capability(${actor}, ${value}) AS ${sql.raw(`c${at}`)}`), sql`,`)},
    illapa_is_administrator(${actor}) AS administrator`)
  return [...templateCapabilities.map((_, at) => row?.[`c${at}`] === true), row?.administrator === true]
}

/** What the workspace shows (the commands decide again under the lock). */
export async function templateAbilities(req: PayloadRequest, actor: number) {
  const [manage, review, publish, administrator] = await readAuthority(req, db => abilities(db as unknown as Reader, actor))
  return { manage, review, publish, direct: administrator && publish }
}
