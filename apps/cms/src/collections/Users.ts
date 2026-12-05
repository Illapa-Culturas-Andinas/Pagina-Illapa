import { sql } from '@payloadcms/db-postgres'
import { APIError, type Access, type CollectionConfig, type PayloadRequest } from 'payload'
import { trustedProvisioning } from '../access/provisioning.ts'
import { isAdministrator } from '../access/administrator.ts'
import { canAccessAdmin } from '../access/editorialAdmin.ts'
import { currentActor, lockAuthority } from '../editorial/authority.ts'
import { globalAccess, hasGlobalCapability, requireGlobalCapability } from '../access/permissions.ts'

const manage = globalAccess('users.manage')

// Payload's own forgot-password operation updates two fields through Local API
// before the caller has authenticated. Authorize that service write once, in
// its originating transaction, without exposing it to ordinary user updates.
const passwordRecovery = new WeakMap<PayloadRequest, { transaction: string | number; email: string }>()
const managerOrSelf: Access = async ({ req }) => await manage({ req }) || (req.user ? { id: { equals: req.user.id } } : false)
const read: Access = async ({ req }) => await hasGlobalCapability(req, 'memberships.manage') ||
  await hasGlobalCapability(req, 'audit.read') || managerOrSelf({ req })

// Authentication lockout (TER-8). The database lets the last recoverable
// administrator be locked only within this temporary window, never extended
// while locked; see 20261127_100001_db_authority.
const lockTime = 10 * 60 * 1000
const lockoutWindow = lockTime + 5 * 60 * 1000
const time = (value: unknown) => value ? new Date(String(value)).getTime() : null
/** An administrator who can sign in again once the lockout window ends. */
const recoverable = (lockUntil: unknown) => { const until = time(lockUntil); return until === null || until <= Date.now() + lockoutWindow }

/** Same rule as `illapa_protect_authority`, on the change Payload is about to write. */
function losesRecovery(original: { role?: unknown; lockUntil?: unknown }, data: { role?: unknown; lockUntil?: unknown }) {
  if (original.role !== 'administrator' || !recoverable(original.lockUntil)) return false
  if (data.role !== undefined && data.role !== 'administrator') return true
  if (data.lockUntil === undefined) return false
  const now = Date.now(), before = time(original.lockUntil), after = time(data.lockUntil)
  return !(after === null || after <= now || before !== null && after <= before || (before === null || before <= now) && after <= now + lockoutWindow)
}

/** Last recoverable administrator (TER-34), including one that is locked right
 * now. The trigger `illapa_protect_authority` is authoritative, including for
 * concurrent requests; this repeats the decision under the shared authority
 * guard so the application answers 409 instead of failing the transaction. */
async function protectLastAdministrator(req: PayloadRequest, id: number | string) {
  const db = await lockAuthority(req)
  const { rows } = await db.execute<{ total: number }>(sql`SELECT count(*)::integer AS total FROM users
    WHERE role = 'administrator' AND id <> ${Number(id)}
    AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP + interval '15 minutes')`)
  if (!rows[0]?.total) throw new APIError('The last administrator cannot be revoked', 409)
}

// A delegated user manager must never gain another account's greater authority
// through a password reset, account deletion, or email change. Evaluate grants
// even while the target is locked because it may recover after the change.
async function protectManagedAccount(req: PayloadRequest, actor: number, target: number) {
  const db = await lockAuthority(req)
  const { rows: [result] } = await db.execute<{ allowed: boolean }>(sql`SELECT EXISTS (
    SELECT 1 FROM users u WHERE u.id = ${target} AND u.role <> 'administrator'
      AND NOT EXISTS (SELECT 1 FROM global_grants g JOIN authorization_role_capabilities c ON c.role_id = g.role_id
        WHERE g.user_id = u.id AND NOT illapa_has_global_capability(${actor}, c.capability))
      AND NOT EXISTS (SELECT 1 FROM site_memberships m JOIN authorization_role_capabilities c ON c.role_id = m.authorization_role_id
        WHERE m.user_id = u.id AND NOT illapa_has_site_capability(${actor}, m.site_id, c.capability))
      AND NOT EXISTS (SELECT 1 FROM editorial_policy_managers d JOIN sites s ON s.site_id = d.site_key
        WHERE d.user_id = u.id AND (NOT illapa_has_site_capability(${actor}, s.id, 'policies.manage')
          OR NOT illapa_has_site_capability(${actor}, s.id, 'declarative.exposure')))) AS allowed`)
  if (!result?.allowed) throw new APIError('La cuenta tiene permisos superiores a los suyos.', 403)
}

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Usuario', plural: 'Usuarios' },
  auth: { useSessions: true, maxLoginAttempts: 5, lockTime },
  admin: { useAsTitle: 'email' },
  access: {
    admin: canAccessAdmin,
    read,
    create: manage,
    update: managerOrSelf,
    delete: manage,
  },
  hooks: {
    beforeOperation: [async ({ operation, req, args }) => {
      if (operation === 'forgotPassword') {
        const transaction = await req.transactionID
        const email = args.data.email
        if (transaction != null && typeof email === 'string') {
          passwordRecovery.set(req, { transaction, email: email.trim().toLowerCase() })
        }
      }
      return args
    }],
    beforeChange: [async ({ data, operation, originalDoc, req }) => {
      const recovery = passwordRecovery.get(req)
      if (recovery && operation === 'update') {
        passwordRecovery.delete(req)
        if (recovery.transaction === await req.transactionID && recovery.email === originalDoc?.email &&
            typeof data.resetPasswordToken === 'string' && typeof data.resetPasswordExpiration === 'string') {
          return { email: originalDoc.email, role: originalDoc.role,
            resetPasswordToken: data.resetPasswordToken, resetPasswordExpiration: data.resetPasswordExpiration }
        }
      }
      // Payload's first-register operation can bypass collection access.
      // Guard the write itself, including that path, with the CLI capability.
      const provisioning = operation === 'create' && Reflect.get(req.context, trustedProvisioning) === true
      if (!provisioning) {
        if (operation === 'create' && !req.user) throw new APIError('Administrative provisioning required', 403)
        await lockAuthority(req)
        const actor = await currentActor(req)
        if (operation === 'create' || Number(originalDoc?.id) !== actor.id) {
          await requireGlobalCapability(req, 'users.manage')
          if (operation === 'update' && actor.role !== 'administrator') await protectManagedAccount(req, actor.id, Number(originalDoc?.id))
        }
        if (operation === 'update' && originalDoc && losesRecovery(originalDoc, data)) await protectLastAdministrator(req, originalDoc.id)
        if (data.role !== undefined && data.role !== (originalDoc?.role ?? 'member') &&
            (actor.role !== 'administrator' || Number(originalDoc?.id) === actor.id)) {
          throw new APIError('Solo otro administrador global puede cambiar esta concesión.', 403)
        }
      }
      // The adapter also rewrites nested sessions after updating the users row.
      // Clear them in the write data so that it cannot reinsert revoked sessions.
      if (operation === 'update' && originalDoc?.role === 'administrator' && data.role === 'member') {
        data.sessions = []
      }
      return data
    }],
    beforeDelete: [async ({ id, req }) => {
      const actor = await requireGlobalCapability(req, 'users.manage')
      const target = await req.payload.findByID({ collection: 'users', id, req, overrideAccess: true, depth: 0, disableErrors: true })
      if (target?.role === 'administrator' && recoverable(target.lockUntil)) await protectLastAdministrator(req, id)
      if (!await isAdministrator({ req })) await protectManagedAccount(req, actor, Number(id))
      if (target?.role === 'administrator' && actor === Number(id)) throw new APIError('Se requiere otro administrador global.', 403)
    }],
  },
  fields: [
    { name: 'role', label: 'Rol', type: 'select', required: true, defaultValue: 'member', options: [{ label: 'Miembro', value: 'member' }, { label: 'Administrador', value: 'administrator' }],
      access: { create: isAdministrator, update: isAdministrator },
    },
  ],
}
