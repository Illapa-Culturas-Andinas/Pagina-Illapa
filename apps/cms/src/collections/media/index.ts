import path from 'node:path'
import type { CollectionConfig } from 'payload'
import type { Access } from 'payload'
import { isAdmin, signedIn } from '../../shared/access.ts'
import { tracked } from '../../shared/activity.ts'
import { l } from '../../shared/i18n.ts'

/** Los archivos son públicos (los pide el navegador del visitante); el listado de la biblioteca, no. */
const readFiles: Access = ({ req, isReadingStaticFile }) => Boolean(req.user) || isReadingStaticFile === true

/** Cada imagen la mantiene quien la subió; el administrador, todas. */
const ownOrAdmin: Access = ({ req }) => {
  if (!req.user) return false
  return isAdmin(req.user) ? true : { uploadedBy: { equals: req.user.id } }
}

/** Biblioteca de imágenes común a todos los sitios. Los archivos viven fuera del
 * código, en MEDIA_DIR (un volumen en Docker). */
export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: l('Imagen', 'Image', 'Imagem'), plural: l('Imágenes', 'Images', 'Imagens') },
  admin: {
    useAsTitle: 'alt',
    defaultColumns: ['filename', 'alt', 'updatedAt'],
    group: l('Contenido', 'Content', 'Conteúdo'),
  },
  access: { read: readFiles, create: signedIn, update: ownOrAdmin, delete: ownOrAdmin },
  hooks: {
    ...tracked('media'),
    beforeChange: [
      ({ data, operation, req }) => {
        if (operation === 'create' && req.user) data.uploadedBy = req.user.id
        return data
      },
    ],
  },
  upload: {
    staticDir: process.env.MEDIA_DIR || path.resolve(process.cwd(), 'media'),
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
      name: 'uploadedBy',
      label: l('Subida por', 'Uploaded by', 'Enviada por'),
      type: 'relationship',
      relationTo: 'users',
      access: { update: () => false },
      admin: { position: 'sidebar', readOnly: true },
    },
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
    // Mientras no haya un banco de imágenes propio, la imagen puede servirse desde su sitio de origen.
    {
      name: 'sourceUrl',
      label: l('Dirección de origen', 'Source URL', 'Endereço de origem'),
      type: 'text',
      validate: (value: unknown) =>
        !value || (typeof value === 'string' && /^https:\/\/[^\s"'<>]+$/.test(value)) ? true : 'https://…',
      admin: {
        position: 'sidebar',
        description: l(
          'Si se indica (https), la web muestra la imagen desde esa dirección en lugar del archivo subido.',
          'If set (https), the website shows the image from this address instead of the uploaded file.',
          'Se indicado (https), o site mostra a imagem desse endereço em vez do arquivo enviado.',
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
