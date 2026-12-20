import type { Image } from '@platform/contracts/content'
import { cmsPublicUrl } from './site.ts'

/** Las imágenes llegan con ruta relativa al CMS; se completan con su dirección pública (la que ve el navegador). */
export const imageSrc = (image: Image) => (image.url.startsWith('/') ? `${cmsPublicUrl()}${image.url}` : image.url)
/** Imagen con dirección completa, lista para pasarla a un componente de cliente. */
export const resolved = <T extends Image | undefined>(image: T): T =>
  image ? ({ ...image, url: imageSrc(image) } as T) : image
