import { sql } from '@payloadcms/db-postgres'
import { APIError, type Access, type CollectionConfig, type PayloadRequest } from 'payload'
import { trustedProvisioning } from '../access/provisioning.ts'
import { isAdministrator } from '../access/administrator.ts'
import { canAccessAdmin } from '../access/editorialAdmin.ts'
import { lockAuthority } from '../editorial/authority.ts'

const administratorOrSelf: Access = async ({ req }) => await isAdministrator({ req }) || (req.user ? { id: { equals: req.user.id } } : false)

// Authentication lockout (TER-8). The database lets the last active administrator
// be locked only for this temporary window; see 20261127_100001_db_authority.
const lockTime = 10 * 60 * 1000
const active = (lockUntil: unknown) => !lockUntil || new Date(String(lockUntil)).getTime() <= Date.now()

/** Last active administrator (TER-34). The trigger `illapa_protect_authority` is
 * authoritative, including for concurrent requests; this repeats the decision
 * under the shared authority guard so the application answers 409 instead of
 * failing the transaction. */
async function protectLastAdministrator(req: PayloadRequest, id: number | string) {
  const db = await lockAuthority(req)
  const { rows } = await db.execute<{ total: number }>(sql`SELECT count(*)::integer AS total FROM users
    WHERE role = 'administrator' AND id <> ${Number(id)} AND (lock_until IS NULL OR lock_until <= CURRENT_TIMESTAMP)`)
  if (!rows[0]?.total) throw new APIError('The last administrator cannot be revoked', 409)
}

export const Users: CollectionConfig = {
  slug: 'users',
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
      if (operation === 'update' && originalDoc?.role === 'administrator' && active(originalDoc.lockUntil)) {
        const demoted = data.role !== undefined && data.role !== 'administrator'
        const locked = data.lockUntil != null && new Date(String(data.lockUntil)).getTime() > Date.now() + lockTime + 5 * 60 * 1000
        if (demoted || locked) await protectLastAdministrator(req, originalDoc.id)
      }
      // The adapter also rewrites nested sessions after updating the users row.
      // Clear them in the write data so that it cannot reinsert revoked sessions.
      if (operation === 'update' && originalDoc?.role === 'administrator' && data.role === 'member') {
        data.sessions = []
      }
      return data
    }],
    beforeDelete: [async ({ id, req }) => {
      const target = await req.payload.findByID({ collection: 'users', id, req, overrideAccess: true, depth: 0, disableErrors: true })
      if (target?.role === 'administrator' && active(target.lockUntil)) await protectLastAdministrator(req, id)
    }],
  },
  fields: [
    { name: 'role', type: 'select', required: true, defaultValue: 'member', options: ['member', 'administrator'],
      access: { create: isAdministrator, update: isAdministrator },
    },
  ],
}
