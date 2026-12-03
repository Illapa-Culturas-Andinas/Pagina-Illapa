import { APIError, type Access, type CollectionConfig } from 'payload'
import { trustedProvisioning } from '../access/provisioning.ts'
import { isAdministrator } from '../access/administrator.ts'
import { canAccessAdmin } from '../access/editorialAdmin.ts'

const administratorOrSelf: Access = async ({ req }) => await isAdministrator({ req }) || (req.user ? { id: { equals: req.user.id } } : false)

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Usuario', plural: 'Usuarios' },
  auth: { useSessions: true },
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
      // The adapter also rewrites nested sessions after updating the users row.
      // Clear them in the write data so that it cannot reinsert revoked sessions.
      if (operation === 'update' && originalDoc?.role === 'administrator' && data.role === 'member') {
        data.sessions = []
      }
      return data
    }],
  },
  fields: [
    { name: 'role', label: 'Rol', type: 'select', required: true, defaultValue: 'member', options: [{ label: 'Miembro', value: 'member' }, { label: 'Administrador', value: 'administrator' }],
      access: { create: isAdministrator, update: isAdministrator },
    },
  ],
}
