import type { Image } from '../../../../packages/contracts/content.ts'

/** Las imágenes llegan con ruta relativa al CMS; se completan con su dirección pública (la que ve el navegador). */
const base = () =>
  (process.env.CMS_PUBLIC_URL || process.env.CMS_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '')
export const imageSrc = (image: Image) => (image.url.startsWith('/') ? `${base()}${image.url}` : image.url)
/** Imagen con dirección completa, lista para pasarla a un componente de cliente. */
export const resolved = <T extends Image | undefined>(image: T): T =>
  image ? ({ ...image, url: imageSrc(image) } as T) : image
