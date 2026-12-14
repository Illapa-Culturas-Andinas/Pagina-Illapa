import type { CollectionConfig } from 'payload'
import { adminOnly } from '../../shared/access.ts'
import { activityActions } from '../../shared/activity.ts'

/** Registro de actividad. Solo lectura para administradores; se muestra dentro de
 * Usuarios, no como un apartado propio. Lo escriben los hooks de las demás colecciones. */
export const Activity: CollectionConfig = {
  slug: 'activity',
  admin: { hidden: true },
  access: { read: adminOnly, create: () => false, update: () => false, delete: () => false },
  timestamps: true,
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', index: true },
    { name: 'action', type: 'select', required: true, options: [...activityActions] },
    { name: 'targetCollection', type: 'text', required: true },
    { name: 'documentId', type: 'text' },
    { name: 'title', type: 'text' },
    { name: 'site', type: 'relationship', relationTo: 'sites' },
  ],
}
