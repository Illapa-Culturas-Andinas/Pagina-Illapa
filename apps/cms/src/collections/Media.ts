import type { CollectionConfig } from 'payload'
import { isAdministrator } from '../access/administrator.ts'

// Assets remain private during the initial bootstrap.
// Public read access requires a reviewed media publication policy.
export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'Archivo multimedia', plural: 'Archivos multimedia' },
  access: {
    read: isAdministrator,
    create: isAdministrator,
    update: isAdministrator,
    delete: isAdministrator,
  },
  fields: [
    { name: 'title', type: 'text', localized: true, required: true },
    { name: 'alt', type: 'text', localized: true },
    { name: 'rightsHolder', type: 'text', required: true },
    { name: 'sourceUrl', type: 'text' },
  ],
  upload: {
    staticDir: 'media',
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'application/pdf'],
    imageSizes: [
      { name: 'card', width: 640, height: 427 },
      { name: 'hero', width: 1440 },
    ],
  },
}
