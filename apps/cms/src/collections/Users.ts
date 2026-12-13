import { sql } from '@payloadcms/db-postgres'
import { APIError, type Access, type CollectionConfig, type PayloadRequest } from 'payload'
import { trustedProvisioning } from '../access/provisioning.ts'
import { isAdministrator } from '../access/administrator.ts'
import { canAccessAdmin } from '../access/editorialAdmin.ts'
import { attestAuthorityActor, markUserAuthentication, identityServiceActor } from '../operations/identityAttestation.ts'
import { requireAuthorityRecipient } from '../access/separationOfDuties.ts'
import { currentActor, lockAuthority, transactionDB } from '../editorial/authority.ts'
import { globalAccess, hasGlobalCapability, requireGlobalCapability, writeAuthority } from '../access/permissions.ts'

const manage = globalAccess('users.manage')

// Payload's own forgot-password operation updates two fields through Local API
// before the caller has authenticated. Authorize that service write once, in
// its originating transaction, without exposing it to ordinary user updates.
const passwordReset = new WeakMap<PayloadRequest, string | number>()
const unlockEmail = new WeakMap<PayloadRequest, string>()
const passwordRecovery = new WeakMap<PayloadRequest, { transaction: string | number; email: string }>()
const self: Access = ({ req }) => req.user?.collection === 'users' ? { id: { equals: req.user.id } } : false
const managerOrSelf: Access = async ({ req }) => await manage({ req }) || self({ req })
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

// A separately authorized account must remain independent of its user manager.
async function protectManagedAccount(db: Awaited<ReturnType<typeof lockAuthority>>, target: number) {
  const { rows: [result] } = await db.execute<{ allowed: boolean }>(sql`SELECT illapa_is_unprivileged_account(${target}) AS allowed`)
  if (!result?.allowed) throw new APIError('No se puede eliminar la cuenta indicada.', 403)
}

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Usuario', plural: 'Usuarios' },
  auth: { useSessions: true, maxLoginAttempts: 5, lockTime },
  disableDuplicate: true,
  admin: {
    useAsTitle: 'email',
    listSearchableFields: ['email'],
    defaultColumns: ['email', 'role', 'createdAt'],
    description: 'Solo un administrador global puede crear cuentas. La recuperación se solicita desde el inicio de sesión. Cambiar el correo o el rol de sistema revoca las sesiones anteriores.',
  },
  access: {
    admin: canAccessAdmin,
    read,
    create: isAdministrator,
    update: async ({ req }) => await isAdministrator({ req }) || self({ req }),
    delete: manage,
    unlock: async ({ req }) => {
      const email = unlockEmail.get(req)
      if (!email) return manage({ req })
      unlockEmail.delete(req)
      const { db, actor } = await writeAuthority(req, 'users.manage')
      const { rows: [target] } = await db.execute<{ id: number }>(sql`SELECT id FROM users WHERE email = ${email}
        AND (${actor.role === 'administrator'} OR illapa_is_unprivileged_account(id))`)
      if (!target) throw new APIError('No se puede desbloquear la cuenta indicada.', 403)
      await attestAuthorityActor(db, actor.id)
      return { id: { equals: target.id } }
    },
  },
  hooks: {
    afterLogout: [({ req }) => { markUserAuthentication(req, 'logout') }],
    beforeOperation: [async ({ operation, req, args }) => {
      markUserAuthentication(req, operation)
      unlockEmail.delete(req)
      if (operation === 'unlock') {
        // Payload's unlock bypasses beforeChange and checks access after it opens its transaction.
        if (args.overrideAccess) throw new APIError('Se requiere autorización para desbloquear la cuenta.', 403)
        unlockEmail.set(req, String(args.data.email).trim().toLowerCase())
      }
      if (operation === 'resetPassword') {
        // Payload later writes the full user row. Lock before it reads the token.
        await lockAuthority(req)
        const transaction = await req.transactionID
        if (transaction != null) passwordReset.set(req, transaction)
      } else passwordReset.delete(req)
      if (operation === 'forgotPassword') {
        const transaction = await req.transactionID
        const email = args.data.email
        if (transaction != null && typeof email === 'string') {
          passwordRecovery.set(req, { transaction, email: email.trim().toLowerCase() })
        }
      }
      return args
    }],
    beforeValidate: [async ({ data, req }) => {
      // This write follows Payload's validation of the token for this user.
      const transaction = passwordReset.get(req)
      passwordReset.delete(req)
      if (transaction != null && transaction === await req.transactionID) {
        await attestAuthorityActor(await transactionDB(req), Number(data?.id))
      }
      return data
    }],
    beforeChange: [async ({ data, operation, originalDoc, req }) => {
      const recovery = passwordRecovery.get(req)
      if (recovery && operation === 'update') {
        passwordRecovery.delete(req)
        if (recovery.transaction === await req.transactionID && recovery.email === originalDoc?.email &&
            typeof data.resetPasswordToken === 'string' && typeof data.resetPasswordExpiration === 'string') {
          const db = await lockAuthority(req)
          const { rows: [account] } = await db.execute<{ email: string; role: string }>(sql`SELECT email, role FROM users WHERE id = ${Number(originalDoc.id)}`)
          if (!account || account.email !== recovery.email) throw new APIError('La cuenta cambió durante la solicitud. Vuelva a intentarlo.', 409)
          await attestAuthorityActor(db, identityServiceActor)
          return { email: account.email, role: account.role,
            resetPasswordToken: data.resetPasswordToken, resetPasswordExpiration: data.resetPasswordExpiration }
        }
      }
      // Payload's first-register operation can bypass collection access.
      // Guard the write itself, including that path, with the CLI capability.
      const provisioning = operation === 'create' && Reflect.get(req.context, trustedProvisioning) === true
      if (!provisioning && operation === 'create' && !req.user) throw new APIError('Administrative provisioning required', 403)
      const db = await lockAuthority(req)
      if (provisioning) {
        await attestAuthorityActor(db, identityServiceActor)
      } else {
        const actor = await currentActor(req)
        if (actor.role !== 'administrator') {
          if (operation === 'create') throw new APIError('El alta de cuentas requiere un administrador global.', 403)
          if (Number(originalDoc?.id) !== actor.id) throw new APIError('No se puede modificar la cuenta indicada.', 403)
        }
        if (operation === 'update' && originalDoc && losesRecovery(originalDoc, data)) await protectLastAdministrator(req, originalDoc.id)
        if (data.role !== undefined && data.role !== (originalDoc?.role ?? 'member') &&
            (actor.role !== 'administrator' || Number(originalDoc?.id) === actor.id)) {
          throw new APIError('Solo otro administrador global puede cambiar esta concesión.', 403)
        }
        if (operation === 'update' && data.role === 'administrator' && originalDoc?.role !== 'administrator') {
          await requireAuthorityRecipient(db, Number(originalDoc?.id))
        }
        await attestAuthorityActor(db, actor.id)
      }
      // Session state belongs to Payload's authentication operations. Prevent
      // its nested writes from reinstating sessions revoked by the SQL guard.
      delete data.sessions
      if (operation === 'update' && originalDoc &&
          (data.role !== undefined && data.role !== originalDoc.role ||
           data.email !== undefined && data.email !== originalDoc.email)) {
        data.sessions = []
      }
      return data
    }],
    beforeDelete: [async ({ id, req }) => {
      const db = await lockAuthority(req)
      const actor = await requireGlobalCapability(req, 'users.manage')
      const target = await req.payload.findByID({ collection: 'users', id, req, overrideAccess: true, depth: 0, disableErrors: true })
      if (target?.role === 'administrator' && recoverable(target.lockUntil)) await protectLastAdministrator(req, id)
      if (!await isAdministrator({ req })) await protectManagedAccount(db, Number(id))
      if (target?.role === 'administrator' && actor === Number(id)) throw new APIError('Se requiere otro administrador global.', 403)
      await attestAuthorityActor(db, actor)
    }],
  },
  fields: [
    { name: 'accountAccess', type: 'ui', admin: { components: { Field: '/admin/users/AccountAccess#AccountAccess' } } },
    { name: 'role', label: 'Rol de sistema', type: 'select', required: true, defaultValue: 'member', options: [{ label: 'Miembro', value: 'member' }, { label: 'Administrador global', value: 'administrator' }],
      admin: { description: 'El administrador global opera en todos los sitios habilitados sin membresías. Los accesos de los miembros se asignan por sitio o mediante concesiones globales.' },
      access: { create: isAdministrator, update: isAdministrator },
    },
  ],
}
