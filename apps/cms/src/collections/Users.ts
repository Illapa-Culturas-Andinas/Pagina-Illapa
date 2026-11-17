import type { CollectionConfig } from 'payload'

const administrator = ({ req }: { req: { user?: { role?: string } | null } }) =>
  req.user?.role === 'administrator'

export const Users: CollectionConfig = {
  slug: 'users',
  auth: true,
  admin: { useAsTitle: 'email' },
  access: {
    read: administrator,
    create: async ({ req, data }) => {
      if (administrator({ req })) return true
      const email = process.env.PAYLOAD_BOOTSTRAP_ADMIN_EMAIL
      if (!email || data?.email !== email) return false
      const users = await req.payload.count({ collection: 'users', overrideAccess: true, req })
      return users.totalDocs === 0
    },
    update: ({ req, id }) => administrator({ req }) || req.user?.id === id,
    delete: administrator,
  },
  hooks: {
    beforeChange: [async ({ data, operation, originalDoc, req }) => {
      if (operation === 'create' && !administrator({ req })) {
        const users = await req.payload.count({ collection: 'users', overrideAccess: true, req })
        if (users.totalDocs !== 0 || !process.env.PAYLOAD_BOOTSTRAP_ADMIN_EMAIL || data.email !== process.env.PAYLOAD_BOOTSTRAP_ADMIN_EMAIL) {
          throw new Error('User bootstrap unavailable')
        }
        data.role = 'administrator'
      }
      if (operation === 'update' && data.role !== undefined && data.role !== originalDoc?.role) {
        if (!administrator({ req })) throw new Error('Role change denied')
        if (originalDoc?.role === 'administrator' && data.role !== 'administrator') {
          const admins = await req.payload.count({ collection: 'users', where: { role: { equals: 'administrator' } }, overrideAccess: true, req })
          if (admins.totalDocs <= 1) throw new Error('Cannot remove the last administrator')
        }
      }
      return data
    }],
    beforeDelete: [async ({ req, id }) => {
      const user = await req.payload.findByID({ collection: 'users', id, overrideAccess: true, req })
      if (user.role === 'administrator') {
        const admins = await req.payload.count({ collection: 'users', where: { role: { equals: 'administrator' } }, overrideAccess: true, req })
        if (admins.totalDocs <= 1) throw new Error('Cannot delete the last administrator')
      }
    }],
  },
  fields: [
    { name: 'role', type: 'select', required: true, defaultValue: 'member', options: ['member', 'administrator'],
      access: { create: administrator, update: administrator },
    },
  ],
}
