import { APIError, type CollectionConfig, type PayloadRequest } from 'payload'
import { isAdministrator } from '../access/administrator'
import { currentActor, lockAuthority } from '../editorial/authority'
import { sql } from '@payloadcms/db-postgres'

async function authorize(req: PayloadRequest, target: unknown) {
  const db = await lockAuthority(req)
  const actor = await currentActor(req)
  const user = typeof target === 'object' && target ? Reflect.get(target, 'id') : target
  if (actor.role !== 'administrator' || Number(user) === actor.id) {
    throw new APIError('Independent administrator required for membership changes', 403)
  }
  await db.execute(sql`SELECT set_config('illapa.actor', ${String(actor.id)}, true)`)
}

export const SiteMemberships: CollectionConfig = {
  slug: 'site-memberships',
  labels: { singular: 'Membresía del sitio', plural: 'Membresías de sitios' },
  access: { read: isAdministrator, create: isAdministrator, update: () => false, delete: isAdministrator },
  // Immutable grants: revoke and create a new grant instead of changing scope/role.
  hooks: {
    beforeChange: [async ({ req, data, operation }) => {
      if (operation !== 'create') throw new APIError('Memberships are immutable; revoke and grant', 403)
      await authorize(req, data.user)
      return data
    }],
    beforeDelete: [async ({ req, id }) => {
      await lockAuthority(req)
      const grant = await req.payload.findByID({ collection: 'site-memberships', id, req, overrideAccess: true, depth: 0 })
      await authorize(req, grant.user)
    }],
  },
  indexes: [{ fields: ['user', 'site', 'role'], unique: true }],
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'site', type: 'relationship', relationTo: 'sites', required: true, index: true },
    { name: 'role', type: 'select', required: true, options: ['editor', 'reviewer', 'publisher'] },
  ],
}
