import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { images, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

/** Galería de imágenes en carrusel. */
export const gallery = define<'gallery'>({
  label: l('Galería', 'Gallery', 'Galeria'),
  fields: [title, images('gallery', 'images', l('Imágenes', 'Images', 'Imagens'), 24)],
  project: (block, context) => {
    const value = read.images(block.images, context, 'gallery')
    return value.length ? { ...read.titled(block), images: value } : null
  },
})
