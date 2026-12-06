import { APIError, type PayloadRequest } from 'payload'
import { currentActor, lockAuthority, preauthenticate, requireEditorialIdentity } from './authority.ts'

/** TER-46/47 · Global authority over linked templates and promotions.
 *
 * Deny by default. Every template operation (create, edit, review, publish,
 * restore, impact, promotion, derivation from a page) is global: a capability
 * granted on a site never grants authority over templates. Until the capability
 * catalog (templates.manage / templates.publish) is wired by the coordinator,
 * the only holder is a current global administrator, re-read from the database
 * under the TER-8/9 authority lock in the same transaction as the write, so a
 * revocation or lockout committed before the decision is always observed.
 *
 * Wiring point: replace the body of `decide` by the capability check; keep the
 * lock, the re-read and the deny-by-default for unknown actions. */
export type TemplateAction = 'manage' | 'review' | 'publish' | 'promote'
const actions: readonly TemplateAction[] = ['manage', 'review', 'publish', 'promote']

function decide(actor: { id: number; role: string }, action: TemplateAction): boolean {
  if (!actions.includes(action)) return false
  return actor.role === 'administrator'
}

/** Inside the caller's write transaction: locks, re-reads and decides. Returns the actor id. */
export async function requireTemplateAuthority(req: PayloadRequest, action: TemplateAction): Promise<number> {
  requireEditorialIdentity(req)
  await lockAuthority(req)
  const actor = await currentActor(req)
  if (!decide(actor, action)) throw new APIError('Se requiere autoridad global sobre plantillas', 403)
  return actor.id
}

/** Read-only endpoints (workspace, impact, sources): the same decision, re-read
 * from the database without taking the write lock. */
export async function readTemplateAuthority(req: PayloadRequest, action: TemplateAction = 'manage'): Promise<number> {
  await preauthenticate(req)
  const id = requireEditorialIdentity(req)
  const result = await req.payload.db.pool.query<{ id: number; role: string }>(`SELECT id, role::text AS role FROM users WHERE id = $1
    AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)`, [id])
  const actor = result.rows[0]
  if (!actor || !decide(actor, action)) throw new APIError('Se requiere autoridad global sobre plantillas', 403)
  return actor.id
}
