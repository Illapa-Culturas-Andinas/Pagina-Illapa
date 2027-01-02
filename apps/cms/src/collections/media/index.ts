import path from 'node:path'
import type { CollectionConfig, Field } from 'payload'
import type { Access } from 'payload'
import { isAdmin, signedIn } from '../../shared/access.ts'
import { tracked } from '../../shared/activity.ts'
import { l } from '../../shared/i18n.ts'
import { imagesPublicUrl } from '../../shared/images.ts'
import { nameAddresses, openStored, publishAddresses, removeStored, replaceStored, storeUpload } from './hooks.ts'

/** Los archivos son públicos (los pide el navegador del visitante); el listado de la biblioteca, no. */
const readFiles: Access = ({ req, isReadingStaticFile }) => Boolean(req.user) || isReadingStaticFile === true

/** Cada imagen la mantiene quien la subió; el administrador, todas. */
const ownOrAdmin: Access = ({ req }) => {
  if (!req.user) return false
  return isAdmin(req.user) ? true : { uploadedBy: { equals: req.user.id } }
}

const onlyHooks = { create: () => false, update: () => false }

/** Un texto para cada mercado. */
const byLanguage: Field = {
  type: 'row',
  fields: [
    { name: 'en', label: 'English', type: 'text', admin: { width: '30%' } },
    { name: 'es', label: 'Español', type: 'text', admin: { width: '30%' } },
    { name: 'pt', label: 'Português', type: 'text', admin: { width: '30%' } },
  ],
}

/** Biblioteca de imágenes común a todos los sitios. Con el servicio de imágenes (IMAGES_PUBLIC_URL) los archivos
 * viven en él y aquí queda solo su ficha; sin él, en MEDIA_DIR (un volumen en Docker). Los que ya estaban en
 * MEDIA_DIR se siguen sirviendo desde el CMS. */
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
    beforeOperation: [openStored],
    afterChange: [...tracked('media').afterChange, replaceStored],
    afterDelete: [...tracked('media').afterDelete, removeStored],
    beforeChange: [
      ({ data, operation, req }) => {
        if (operation === 'create' && req.user) data.uploadedBy = req.user.id
        return data
      },
      nameAddresses,
      storeUpload,
    ],
    afterRead: [publishAddresses],
  },
  // Lo que necesita `publishAddresses`, aunque quien lee pida otros campos.
  forceSelect: {
    alt: true,
    altTranslations: true,
    urlNames: true,
    imageId: true,
    variants: true,
    focalX: true,
    focalY: true,
  },
  upload: {
    disableLocalStorage: Boolean(imagesPublicUrl()),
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
    {
      name: 'urlNames',
      label: l(
        'Nombre de la imagen en la URL, para cada mercado',
        'Image name in the URL, for each market',
        'Nome da imagem na URL, para cada mercado',
      ),
      type: 'group',
      admin: {
        condition: () => Boolean(imagesPublicUrl()),
        description: l(
          'Ayuda al SEO: lo leen los buscadores (camino-inca, inca-trail…). Vacío, sale del texto alternativo de ese idioma. Debajo ve la dirección completa.',
          'Helps SEO: search engines read it (camino-inca, inca-trail…). If empty, it comes from the alt text in that language. The full address is shown below.',
          'Ajuda o SEO: os buscadores o leem (camino-inca, inca-trail…). Vazio, vem do texto alternativo desse idioma. Abaixo aparece o endereço completo.',
        ),
      },
      fields: [byLanguage],
    },
    { name: 'addresses', type: 'ui', admin: { components: { Field: '/admin/media/Addresses#Addresses' } } },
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
      fields: [byLanguage],
    },
    {
      name: 'titles',
      label: l('Título por idioma', 'Title by language', 'Título por idioma'),
      type: 'group',
      admin: {
        description: l(
          'Opcional. Aparece al pasar el ratón por la imagen.',
          'Optional. Shown when hovering over the image.',
          'Opcional. Aparece ao passar o mouse sobre a imagem.',
        ),
      },
      fields: [byLanguage],
    },
    // Lo que responde el servicio de imágenes. Solo lo escriben los hooks: quien edita no puede apuntar a otra imagen.
    { name: 'imageId', type: 'text', access: onlyHooks, admin: { hidden: true } },
    { name: 'variants', type: 'json', access: onlyHooks, admin: { hidden: true } },
  ],
}
