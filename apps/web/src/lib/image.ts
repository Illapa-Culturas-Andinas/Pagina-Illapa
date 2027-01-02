import type { Image } from '@platform/contracts/content'
import { cmsPublicUrl } from './site.ts'

/** Las imágenes llegan con ruta relativa al CMS; se completan con su dirección pública (la que ve el navegador). */
export const imageSrc = (image: Pick<Image, 'url'>) =>
  image.url.startsWith('/') ? `${cmsPublicUrl()}${image.url}` : image.url
/** La misma foto para un hueco que no cambia de forma en el móvil. */
export const steady = <T extends Image | undefined>(image: T): T =>
  image ? ({ ...image, small: undefined } as T) : image
/** Imagen con dirección completa, lista para pasarla a un componente de cliente. */
export const resolved = <T extends Image | undefined>(image: T): T =>
  image ? ({ ...image, url: imageSrc(image) } as T) : image
