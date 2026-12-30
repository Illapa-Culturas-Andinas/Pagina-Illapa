/**
 * Lo que acuerdan el CMS y el servicio de imágenes: quién firma, qué responde y cómo es la dirección
 * pública de una imagen. El servicio la encuentra por su identificador; el mercado y el nombre los
 * decide el CMS y pueden cambiar sin mover ningún archivo ni romper la dirección anterior.
 */

/** Destinatario de las órdenes que el CMS envía al servicio de imágenes. */
export const imagesAudience = 'platform-images'

/** Lo que se firma para borrar una imagen (al subirla se firma el propio archivo). */
export const removalOf = (id: string): string => `delete:${id}`

/** Una versión publicada de la imagen, en WebP. */
export type ImageVariant = { width: number; height: number; bytes: number }

/** Lo que responde el servicio al guardar una imagen; las versiones, de menor a mayor. */
export type StoredImage = { id: string; variants: ImageVariant[] }

const id = '[0-9a-f]{16}'
const address = new RegExp(`^/[a-z]{2}/(?:[a-z0-9-]{1,200}-)?(${id})-([1-9][0-9]{1,3})\\.webp$`)

export const isImageId = (value: unknown): value is string =>
  typeof value === 'string' && new RegExp(`^${id}$`).test(value)

/** `/es/camino-inca-0123456789abcdef-1920.webp` */
export const imagePath = (market: string, name: string, imageId: string, width: number): string =>
  `/${market}/${name ? `${name}-` : ''}${imageId}-${width}.webp`

/** La imagen y el ancho que pide una dirección, o `null` si no es la de una imagen. */
export function readImagePath(path: string): { id: string; width: number } | null {
  const match = address.exec(path)
  return match ? { id: match[1], width: Number(match[2]) } : null
}
