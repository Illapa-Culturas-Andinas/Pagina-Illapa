import { APIError, type CollectionConfig } from 'payload'
import { mediaRead } from '../media/read.ts'

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'Archivo multimedia', plural: 'Archivos multimedia' },
  admin: { useAsTitle: 'title', description: 'Use Medios editoriales para cargar, revisar y publicar.' },
  access: { read: mediaRead, create: () => false, update: () => false, delete: () => false },
  hooks: { beforeOperation: [({ operation, args }) => {
    if (!['read', 'count'].includes(operation)) throw new APIError('Use el flujo de medios', 403)
    return { ...args, overrideAccess: false }
  }] },
  fields: [
    { name: 'site', type: 'relationship', relationTo: 'sites', index: true },
    { name: 'title', type: 'text', localized: true, required: true },
    { name: 'alt', type: 'text', localized: true },
    { name: 'rightsHolder', type: 'text', required: true },
    { name: 'sourceUrl', type: 'text' },
    { name: 'license', type: 'text' },
    { name: 'rightsEvidence', type: 'text' },
    { name: 'revision', type: 'text' },
    { name: 'kind', type: 'text' },
    { name: 'state', type: 'text' },
  ],
}
