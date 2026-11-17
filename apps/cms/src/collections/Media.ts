import type { CollectionConfig } from 'payload'

// Assets remain private during the initial bootstrap.
// Public read access requires a reviewed media publication policy.
export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    read: ({ req }) => Boolean(req.user),
    create: ({ req }) => Boolean(req.user),
    update: ({ req }) => Boolean(req.user),
    delete: ({ req }) => Boolean(req.user),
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
