import { APIError, type CollectionConfig } from 'payload'
import { trustedProvisioning } from '../access/provisioning.ts'
import { isAdministrator } from '../access/administrator.ts'

export const Users: CollectionConfig = {
  slug: 'users',
  auth: { useSessions: true },
  admin: { useAsTitle: 'email' },
  access: {
    admin: isAdministrator,
    read: async ({ req }) => await isAdministrator({ req }) || (req.user ? { id: { equals: req.user.id } } : false),
    create: isAdministrator,
    update: async ({ req }) => await isAdministrator({ req }) || (req.user ? { id: { equals: req.user.id } } : false),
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
    { name: 'role', type: 'select', required: true, defaultValue: 'member', options: ['member', 'administrator'],
      access: { create: isAdministrator, update: isAdministrator },
    },
  ],
}
