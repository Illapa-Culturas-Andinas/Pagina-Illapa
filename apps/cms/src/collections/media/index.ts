import path from 'node:path'
import type { CollectionConfig } from 'payload'
import { adminOnly, anyone, signedIn } from '../../shared/access.ts'
import { tracked } from '../../shared/activity.ts'
import { l } from '../../shared/i18n.ts'

/** Biblioteca de imágenes común a todos los sitios. Los archivos viven fuera del
 * código, en ILLAPA_MEDIA_DIR (un volumen en Docker). */
export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: l('Imagen', 'Image', 'Imagem'), plural: l('Medios', 'Media', 'Mídia') },
  admin: {
    useAsTitle: 'alt',
    defaultColumns: ['filename', 'alt', 'updatedAt'],
    group: l('Contenido', 'Content', 'Conteúdo'),
  },
  access: { read: anyone, create: signedIn, update: signedIn, delete: adminOnly },
  hooks: tracked('media'),
  upload: {
    staticDir: process.env.ILLAPA_MEDIA_DIR || path.resolve(process.cwd(), 'media'),
    // Sin SVG: puede contener guiones y se serviría desde el mismo origen que el panel.
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
    adminThumbnail: 'card',
    imageSizes: [
      { name: 'card', width: 720, formatOptions: { format: 'webp', options: { quality: 78 } } },
      {
        name: 'large',
        width: 1920,
        withoutEnlargement: true,
        formatOptions: { format: 'webp', options: { quality: 80 } },
      },
    ],
  },
  fields: [
    {
      name: 'alt',
      label: l('Texto alternativo', 'Alt text', 'Texto alternativo'),
      type: 'text',
      required: true,
      admin: {
        description: l(
          'Describe la imagen para lectores de pantalla y buscadores.',
          'Describes the image for screen readers and search engines.',
          'Descreve a imagem para leitores de tela e buscadores.',
        ),
      },
    },
    // La biblioteca es común a los tres mercados: cada sitio usa el texto de su idioma y, si falta, el general.
    {
      name: 'altTranslations',
      label: l('Texto alternativo por idioma', 'Alt text by language', 'Texto alternativo por idioma'),
      type: 'group',
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'en', label: 'English', type: 'text' },
            { name: 'es', label: 'Español', type: 'text' },
            { name: 'pt', label: 'Português', type: 'text' },
          ],
        },
      ],
    },
  ],
}
