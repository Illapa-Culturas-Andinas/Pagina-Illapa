import { sql } from '@payloadcms/db-postgres'
import { APIError, type Access, type CollectionConfig, type PayloadRequest } from 'payload'
import { trustedProvisioning } from '../access/provisioning.ts'
import { isAdministrator } from '../access/administrator.ts'
import { canAccessAdmin } from '../access/editorialAdmin.ts'
import { lockAuthority } from '../editorial/authority.ts'

const administratorOrSelf: Access = async ({ req }) => await isAdministrator({ req }) || (req.user ? { id: { equals: req.user.id } } : false)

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

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Usuario', plural: 'Usuarios' },
  auth: { useSessions: true, maxLoginAttempts: 5, lockTime },
  admin: { useAsTitle: 'email' },
  access: {
    admin: canAccessAdmin,
    read: administratorOrSelf,
    create: isAdministrator,
    update: administratorOrSelf,
    delete: isAdministrator,
  },
  hooks: {
    beforeChange: [async ({ data, operation, originalDoc, req }) => {
      // Payload's first-register operation can bypass collection access.
      // Guard the write itself, including that path, with the CLI capability.
      if (operation === 'create' && !Reflect.get(req.context, trustedProvisioning) && !await isAdministrator({ req })) {
        throw new APIError('Administrative provisioning required', 403)
      }
      if (operation === 'update' && originalDoc && losesRecovery(originalDoc, data)) await protectLastAdministrator(req, originalDoc.id)
      // The adapter also rewrites nested sessions after updating the users row.
      // Clear them in the write data so that it cannot reinsert revoked sessions.
      if (operation === 'update' && originalDoc?.role === 'administrator' && data.role === 'member') {
        data.sessions = []
      }
      return data
    }],
    beforeDelete: [async ({ id, req }) => {
      const target = await req.payload.findByID({ collection: 'users', id, req, overrideAccess: true, depth: 0, disableErrors: true })
      if (target?.role === 'administrator' && recoverable(target.lockUntil)) await protectLastAdministrator(req, id)
    }],
  },
  fields: [
    { name: 'role', label: 'Rol', type: 'select', required: true, defaultValue: 'member', options: [{ label: 'Miembro', value: 'member' }, { label: 'Administrador', value: 'administrator' }],
      access: { create: isAdministrator, update: isAdministrator },
    },
  ],
}
