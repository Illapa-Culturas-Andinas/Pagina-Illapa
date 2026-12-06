/** TER-34 · Application attestation of identity and authority writes.
 *
 * Closes the identity chain of the runtime credential: with `illapa_app` alone
 * one could write accounts, password hashes, reset tokens, roles, lockouts,
 * sessions, site memberships, policy delegations and policies, then sign in
 * through the CMS and decide with those accounts. Migration
 * 20261202_120000_identity_attestation makes PostgreSQL refuse every row
 * written to `users`, `users_sessions`, `site_memberships`, `policy_delegations`
 * and `editorial_policies` by a runtime session unless the transaction carries
 * an identity attestation: HMAC-SHA256 with ILLAPA_ATTESTATION_KEY over
 * `identity`, the database instance nonce and the current transaction (same
 * encoding as the decision attestation, `attestationMessage`). Only the CMS
 * process holds the key; the database copy is in `illapa_vault`.
 *
 * Unlike a decision attestation it is not bound to one row: it states "this
 * transaction was opened by the CMS process", which is what the runtime
 * credential alone can never prove. Which identity rows the CMS writes is
 * decided by Payload access control, the collection hooks and the authority
 * triggers (last administrator, independent administrator for memberships and
 * delegations), which still run. A transaction id is never reused in a cluster
 * and the instance nonce changes with every vault generation, so a captured
 * value is useless in any other transaction.
 *
 * Payload writes these collections through its database adapter, sometimes
 * outside a request transaction (failed-login counters and lockout,
 * password-reset throttling). `attestIdentityWrites` wraps the adapter so each
 * such write runs in a transaction attested immediately before it: the request
 * transaction when there is one, otherwise a short transaction of its own,
 * committed right after the write (the same visibility as the autocommit
 * statement it replaces). Without the key every identity write answers 503.
 */
import { createHmac } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { APIError, type BaseDatabaseAdapter, type Payload } from 'payload'
import { attestationKey, attestationMessage, type AttestationKey } from './attestation.ts'

/** Collections with SQL identity or actor guards. Roles and global grants verify the actor through illapa_authorization_actor. */
export const identityCollections = ['users', 'site-memberships', 'policy-delegations', 'editorial-policies', 'authorization-roles', 'global-grants'] as const
const guarded = new Set<string>(identityCollections)
export const identitySetting = 'illapa.identity_attestation'

/** `<key id>:<hex HMAC>` over the identity kind, this database generation and transaction. */
export function identityAttestationValue(key: AttestationKey, instance: string, tx: string) {
  return `${key.id}:${createHmac('sha256', key.secret).update(attestationMessage('identity', instance, tx, [])).digest('hex')}`
}

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }> }

export function authorityActorAttestationValue(key: AttestationKey, instance: string, tx: string, actor: number) {
  const digest = createHmac('sha256', key.secret).update(attestationMessage('authority-actor', instance, tx, [String(actor)])).digest('hex')
  return key.id + ':' + digest
}

/** The authorization triggers verify the actor in addition to the CMS identity. */
export async function attestAuthorityActor(db: Executor, actor: number) {
  const key = attestationKey()
  if (!key) throw new APIError('Application attestation key unavailable', 503)
  const { rows: [context] } = await db.execute(sql`SELECT instance, tx FROM illapa_attestation_context()`) as { rows: { instance: string | null; tx: string }[] }
  if (!context?.instance) throw new APIError('Database attestation context unavailable', 503)
  const value = authorityActorAttestationValue(key, context.instance, context.tx, actor)
  await db.execute(sql`SELECT set_config('illapa.actor', ${String(actor)}, true),
    set_config('illapa.authority_actor_attestation', ${value}, true)`)
}

// A schema below 20261202_120000 (disposable down/up rehearsal) verifies nothing.
let verifying = false
async function databaseVerifies(db: Executor) {
  if (verifying) return true
  const { rows: [row] } = await db.execute(sql`SELECT to_regprocedure('public.illapa_identity_guard()') IS NOT NULL AS ready`) as { rows: { ready: boolean }[] }
  verifying = row?.ready === true
  return verifying
}

// Transactions already attested. A setting made with is_local is undone if a
// savepoint around it rolls back; the guard then refuses the write (fail closed).
const attested = new WeakSet<object>()

/** Attests the transaction `db` for identity writes. Fails closed (503) without the key. */
export async function attestIdentity(db: Executor) {
  const key = attestationKey()
  if (!key) throw new APIError('Application attestation key unavailable', 503)
  if (attested.has(db) || !await databaseVerifies(db)) return
  const { rows: [context] } = await db.execute(sql`SELECT instance, tx FROM illapa_attestation_context()`) as { rows: { instance: string | null; tx: string }[] }
  if (!context?.instance) throw new APIError('Database attestation context unavailable', 503)
  await db.execute(sql`SELECT set_config(${identitySetting}, ${identityAttestationValue(key, context.instance, context.tx)}, true)`)
  attested.add(db)
}

// These authentication operations run below Payload's ordinary change hooks.
export const identityServiceActor = 0
const authOperations = new WeakMap<object, string>()
export function markUserAuthentication(req: object, operation: string) {
  if (['login', 'logout', 'refresh', 'resetPassword'].includes(operation)) authOperations.set(req, operation)
  else authOperations.delete(req)
}

type WriteArgs = {
  collection?: string; data?: object; req?: { transactionID?: unknown }; returning?: boolean
}

function sessionWrite(method: string, args: WriteArgs): WriteArgs {
  if (method !== 'updateOne' || args.collection !== 'users' || args.returning !== false || !args.data ||
    args.req && !authOperations.has(args.req) || !('sessions' in args.data)) return args
  // Payload passes its user snapshot when persisting sessions. Keep it from
  // overwriting identity fields changed since the authentication read.
  const { sessions } = args.data
  return { ...args, data: { sessions, updatedAt: Reflect.get(args.data, 'updatedAt') } }
}

function isUserLoginWrite(method: string, { collection, req, data }: WriteArgs) {
  if (method !== 'updateOne' || collection !== 'users' || !data) return false
  const fields = Object.keys(data)
  // Payload updates failed-attempt counters outside the request transaction.
  if (!req) return fields.every(field => field === 'loginAttempts' || field === 'lockUntil')
  return authOperations.get(req) === 'login' && fields.every(field => ['loginAttempts', 'lockUntil', 'hash', 'salt'].includes(field))
}
type Write = (args: WriteArgs) => Promise<unknown>
type Sessions = Record<string | number, { db: unknown } | undefined>
const writes = ['create', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'upsert'] as const

async function inAttestedTransaction(adapter: BaseDatabaseAdapter, method: string, args: WriteArgs, write: Write) {
  const attestWrite = async (db: Executor) => {
    await attestIdentity(db)
    if (isUserLoginWrite(method, args) && await databaseVerifies(db)) await attestAuthorityActor(db, identityServiceActor)
  }
  const sessions = (adapter as unknown as { sessions?: Sessions }).sessions ?? {}
  const current = args.req?.transactionID == null ? undefined : await args.req.transactionID as string | number | undefined
  const session = current == null ? undefined : sessions[current]
  if (session) {
    await attestWrite(session.db as Executor)
    return write(args)
  }
  const id = await adapter.beginTransaction()
  if (id == null) throw new APIError('Identity writes require a database transaction', 503)
  try {
    await attestWrite(sessions[id]!.db as Executor)
    // Only the transaction changes; every other request property is the caller's.
    const req = args.req ? new Proxy(args.req, { get: (target, property) => property === 'transactionID' ? id : Reflect.get(target, property) })
      : { transactionID: id }
    const result = await write({ ...args, req })
    await adapter.commitTransaction(id)
    return result
  } catch (error) {
    await adapter.rollbackTransaction(id)
    throw error
  }
}

/** Wraps the write methods of the adapter for the identity collections. */
export function wrapIdentityWrites<T extends BaseDatabaseAdapter>(adapter: T): T {
  for (const name of writes) {
    const original = adapter[name] as unknown as Write | undefined
    if (typeof original !== 'function') continue
    Object.assign(adapter, {
      [name]: (args: WriteArgs) => args?.collection && guarded.has(args.collection)
        ? inAttestedTransaction(adapter, name, sessionWrite(name, args), next => original.call(adapter, next))
        : original.call(adapter, args),
    })
  }
  return adapter
}

/** Applied to the result of `postgresAdapter(...)` in payload.config.ts. */
export function attestIdentityWrites<R extends { init: (args: { payload: Payload }) => BaseDatabaseAdapter }>(result: R): R {
  return { ...result, init: (args: { payload: Payload }) => wrapIdentityWrites(result.init(args)) }
}
