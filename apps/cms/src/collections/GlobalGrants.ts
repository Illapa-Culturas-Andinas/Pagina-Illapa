import { APIError, type CollectionConfig } from 'payload'
import { authorizeGrant } from '../access/grants'
import { globalAccess } from '../access/permissions'
import { lockAuthority } from '../editorial/authority'

const manage = globalAccess('memberships.manage')

export const GlobalGrants: CollectionConfig = {
  slug: 'global-grants',
  labels: { singular: 'Concesión global', plural: 'Concesiones globales' },
  graphQL: false,
  lockDocuments: false,
  disableDuplicate: true,
  admin: { defaultColumns: ['user', 'role', 'createdAt'] },
  access: { read: manage, create: manage, update: () => false, delete: manage },
  hooks: {
    beforeChange: [async ({ req, data, operation }) => {
      if (operation !== 'create') throw new APIError('Revoque la concesión global para cambiarla.', 403)
      await authorizeGrant(req, data.user, null, data.role)
      return data
    }],
    beforeDelete: [async ({ req, id }) => {
      await lockAuthority(req)
      const grant = await req.payload.findByID({ collection: 'global-grants', id, req, overrideAccess: true, depth: 0 })
      await authorizeGrant(req, grant.user, null, grant.role, undefined, true)
    }],
  },
  fields: [
    { name: 'user', label: 'Persona', type: 'relationship', relationTo: 'users', required: true, index: true, admin: { allowCreate: false } },
    { name: 'role', label: 'Rol global', type: 'relationship', relationTo: 'authorization-roles', required: true, index: true,
      filterOptions: { scope: { equals: 'global' } }, admin: { allowCreate: false } },
  ],
}
