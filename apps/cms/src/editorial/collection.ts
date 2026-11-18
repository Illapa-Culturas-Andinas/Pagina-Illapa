import { APIError, type Access, type CollectionConfig, type Field } from 'payload'
import { editorialCommand, isEditorialWrite } from './workflow'
import { requireEditorialIdentity } from './authority'

const readSite: Access = async ({ req }) => {
  if (!req.user || req.user.collection !== 'users') return false
  const result = await req.payload.db.pool.query<{ site_id: number }>(`SELECT m.site_id FROM site_memberships m
    JOIN users u ON u.id = m.user_id WHERE u.id = $1 AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)`, [req.user.id])
  return { site: { in: result.rows.map(row => row.site_id) } }
}

/** Compose into TER-10. Only flat, named content fields; no client-owned metadata. */
export function editorialCollection(slug: string, fields: Field[]): CollectionConfig {
  const contentFields = fields.map(field => {
    if (!('name' in field) || ['site', '_status', 'id', 'createdAt', 'updatedAt'].includes(field.name)) {
      throw new Error('Editorial fields must have unreserved names')
    }
    if ('localized' in field && field.localized) throw new Error('Localized editorial revisions require a separate locale contract')
    if (['array', 'blocks', 'group', 'tabs', 'row', 'collapsible', 'ui', 'join'].includes(field.type)) {
      throw new Error('Editorial factory currently supports flat persisted fields')
    }
    return field.name
  })
  return {
    slug,
    versions: { drafts: true, maxPerDoc: 0 },
    access: {
      read: readSite, readVersions: () => false,
      create: ({ req }) => isEditorialWrite(req), update: ({ req }) => isEditorialWrite(req), delete: () => false,
    },
    hooks: {
      beforeOperation: [({ args, operation, req }) => {
        if (['create', 'update', 'delete', 'restoreVersion'].includes(operation) && !isEditorialWrite(req)) {
          throw new APIError('Use the authorized editorial workflow', 403)
        }
        return args
      }],
    },
    endpoints: [{ path: '/editorial', method: 'post', handler: async req => {
      requireEditorialIdentity(req)
      const input: unknown = await req.json?.()
      return Response.json(await editorialCommand(req, slug, contentFields, input))
    } }],
    fields: [
      { name: 'site', type: 'relationship', relationTo: 'sites', required: true, index: true },
      ...fields,
    ],
  }
}
