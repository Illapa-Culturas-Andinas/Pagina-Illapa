import { sql } from '@payloadcms/db-postgres'
import { APIError, ValidationError, type CollectionConfig } from 'payload'
import { authorizeGrant, relationshipID } from '../access/grants'
import { globalAccess } from '../access/permissions'
import { lockAuthority } from '../editorial/authority'

const manage = globalAccess('memberships.manage')

export const SiteMemberships: CollectionConfig = {
  slug: 'site-memberships',
  labels: { singular: 'Acceso por sitio', plural: 'Accesos por sitio' },
  lockDocuments: false,
  disableDuplicate: true,
  admin: { defaultColumns: ['user', 'site', 'authorizationRole', 'updatedAt'],
    description: 'Una membresía asigna un rol a una cuenta en un sitio. Cambie el rol guardando la membresía o elimínela para revocar ese acceso.' },
  access: { read: manage, create: manage, update: manage, delete: manage },
  hooks: {
    beforeChange: [async ({ req, data, originalDoc, operation }) => {
      const user = data.user ?? originalDoc?.user
      const site = data.site ?? originalDoc?.site
      if (operation === 'update' && originalDoc && (relationshipID(user) !== relationshipID(originalDoc.user) || relationshipID(site) !== relationshipID(originalDoc.site))) {
        throw new APIError('La persona y el sitio de una membresía son permanentes.', 403)
      }
      const db = await lockAuthority(req)
      let role = data.authorizationRole
      if (!role && operation === 'create' && data.role) {
        // Existing API clients can still use the three stable preset keys.
        const { rows } = await db.execute<{ id: number }>(sql`SELECT id FROM authorization_roles WHERE preset = ${data.role}`)
        role = rows[0]?.id
      }
      role ??= originalDoc?.authorizationRole
      if (!relationshipID(role)) throw new ValidationError({ errors: [{ path: 'authorizationRole', message: 'Seleccione el rol del sitio.' }] })
      await authorizeGrant(req, user, site, role, originalDoc?.authorizationRole)
      return { ...data, authorizationRole: role }
    }],
    beforeDelete: [async ({ req, id }) => {
      await lockAuthority(req)
      const grant = await req.payload.findByID({ collection: 'site-memberships', id, req, overrideAccess: true, depth: 0 })
      await authorizeGrant(req, grant.user, grant.site, grant.authorizationRole, undefined, true)
    }],
  },
  fields: [
    { name: 'membershipContext', type: 'ui', admin: { components: { Field: '/admin/users/MembershipContext#MembershipContext' } } },
    { name: 'user', label: 'Cuenta', type: 'relationship', relationTo: 'users', required: true, index: true,
      admin: { condition: (_data, siblingData) => !siblingData.id, allowCreate: false } },
    { name: 'site', label: 'Sitio', type: 'relationship', relationTo: 'sites', required: true, index: true,
      admin: { condition: (_data, siblingData) => !siblingData.id, allowCreate: false } },
    { name: 'authorizationRole', label: 'Rol del sitio', type: 'relationship', relationTo: 'authorization-roles',
      filterOptions: { scope: { equals: 'site' } }, index: true,
      admin: { allowCreate: false, description: 'Las capacidades de este rol se conceden únicamente en el sitio seleccionado.' } },
    { name: 'role', type: 'select', options: ['editor', 'reviewer', 'publisher'], admin: { hidden: true } },
  ],
}
