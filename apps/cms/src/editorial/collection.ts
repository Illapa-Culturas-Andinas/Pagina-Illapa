import { APIError, type Access, type CollectionConfig, type Field } from 'payload'
import { editorialCommand, isEditorialWrite } from './workflow'
import { requireEditorialIdentity } from './authority'
import { assertSameOrigin } from './workspace'
import { activeSiteKey, narrowToActiveSite } from './activeSite'

/** Membership scope, narrowed to the administrative active site when the
 * request carries one (ADR-007 §2.2). The preference can never widen access. */
export const readSite: Access = async ({ req }) => {
  if (!req.user || req.user.collection !== 'users') return false
  const preference = activeSiteKey(req.headers?.get('cookie'))
  const result = await req.payload.db.pool.query<{ site_id: number; site_key: string; status: string }>(`SELECT m.site_id, s.site_id AS site_key, s.status::text AS status FROM site_memberships m
    JOIN users u ON u.id = m.user_id JOIN sites s ON s.id = m.site_id
    WHERE u.id = $1 AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)`, [req.user.id])
  const active = result.rows.find(row => row.site_key === preference)
  const scope = narrowToActiveSite(result.rows.map(row => row.site_id), active ? { id: active.site_id, status: active.status } : null, preference !== null)
  return { site: { in: scope } }
}

/** Closed persisted field contract, recursively checked; locales need a separate
 * version contract. Compound values are included in the native version digest.
 */
export type EditorialExtension = {
  /** Server-owned workspace registration; extensions are discoverable by default. */
  workspace?: { label: string; enabled?: boolean }
  publishedReferencesOnly?: boolean
  /** Permit draft references, but require published targets at publication. */
  publishedReferencesOnPublish?: boolean
  uniqueSite?: boolean
  slug: string
  /** Scalar numbers are integers unless the server sets custom.illapaDecimal to true. */
  fields: Field[]
  /** Route ownership is opt-in and requires an approved route migration. */
  routable?: boolean
}

export function editorialCollection({ slug, fields, workspace = { label: slug }, publishedReferencesOnly = false, publishedReferencesOnPublish = false, uniqueSite = false, routable = false }: EditorialExtension): CollectionConfig {
  const labels: Record<string, { singular: string; plural: string }> = { tours: { singular: 'Tour', plural: 'Tours' }, destinations: { singular: 'Destino', plural: 'Destinos' }, experiences: { singular: 'Experiencia', plural: 'Experiencias' }, articles: { singular: 'Artículo', plural: 'Artículos' }, pages: { singular: 'Página', plural: 'Páginas' },
    categories: { singular: 'Categoría', plural: 'Categorías' }, tags: { singular: 'Etiqueta', plural: 'Etiquetas' }, 'site-settings': { singular: 'Ajustes del sitio', plural: 'Ajustes de los sitios' } }
  function check(field: Field) {
    if ('localized' in field && field.localized) throw new Error('Localized editorial revisions require a separate locale contract')
    if (!['text', 'textarea', 'checkbox', 'number', 'date', 'select', 'richText', 'relationship', 'array', 'blocks', 'group'].includes(field.type)) throw new Error('Unsupported editorial field')
    if ('fields' in field) field.fields.forEach(check)
    if (field.type === 'blocks') field.blocks.forEach(block => block.fields.forEach(check))
  }
  const contentFields = fields.map(field => {
    if (!('name' in field) || ['site', '_status', 'id', 'createdAt', 'updatedAt'].includes(field.name)) {
      throw new Error('Editorial fields must have unreserved names')
    }
    check(field)
    return field.name
  })
  return {
    slug,
    labels: labels[slug],
    custom: { illapaEditorial: { routable, publishedReferencesOnly, publishedReferencesOnPublish, contentFields: Object.freeze(contentFields), workspace: { label: workspace.label, enabled: workspace.enabled !== false } } },
    admin: { useAsTitle: 'title', description: 'Cree, edite y revise desde el Espacio editorial del menú.' },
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
      assertSameOrigin(req)
      const input: unknown = await req.json?.()
      return Response.json(await editorialCommand(req, slug, contentFields, input))
    } }],
    fields: [
      { name: 'site', type: 'relationship', relationTo: 'sites', required: true, index: true, unique: uniqueSite },
      ...fields,
    ],
  }
}
