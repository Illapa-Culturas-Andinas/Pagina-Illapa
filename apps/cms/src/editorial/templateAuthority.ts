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
 * PostgreSQL repeats the same mapping (migration 20261206_010000); the unit test
 * `mvp-integration.test.mjs` keeps both lists equal. */
export type TemplateAction = 'manage' | 'review' | 'publish' | 'promote'
export const templateCapability: Record<TemplateAction, GlobalCapability> = {
  manage: 'templates.manage', promote: 'templates.manage', review: 'templates.publish', publish: 'templates.publish',
}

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

/** Read-only endpoints (workspace, impact, sources): the same decision, re-read
 * from the database without taking the write lock. */
export async function readTemplateAuthority(req: PayloadRequest, action: TemplateAction = 'manage'): Promise<number> {
  await preauthenticate(req)
  const actor = requireEditorialIdentity(req)
  if (!await readAuthority(req, db => holds(db, actor, action))) throw new APIError('Se requiere autoridad global sobre plantillas', 403)
  return actor
}
