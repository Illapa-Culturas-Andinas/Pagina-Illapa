/**
 * Lo que acuerdan el CMS y el servicio de imágenes: quién firma, qué responde y cómo es la dirección
 * pública de una imagen. El servicio la encuentra por su identificador; el mercado y el nombre los
 * decide el CMS y pueden cambiar sin mover ningún archivo ni romper la dirección anterior.
 */

/** Destinatario de las órdenes que el CMS envía al servicio de imágenes. */
export const imagesAudience = 'platform-images'

/** Lo que se firma para borrar una imagen (al subirla se firma el propio archivo). */
export const removalOf = (id: string): string => `delete:${id}`

/**
 * Las formas en que las plantillas de la web muestran una foto, con los anchos que hacen falta de cada una.
 * El servicio prepara un recorte por forma al guardar la imagen; qué plantilla usa cuál lo sabe el CMS
 * (`apps/cms/src/shared/imageSlots.ts`).
 */
export const imageFrames = {
  '2x1': { ratio: 2, widths: [1200, 1920] },
  '3x2': { ratio: 3 / 2, widths: [480, 720, 1200] },
  '3x4': { ratio: 3 / 4, widths: [480, 720, 1080] },
  '1x1': { ratio: 1, widths: [240, 480, 720] },
} as const

export type ImageFrame = keyof typeof imageFrames
export const frameNames = Object.keys(imageFrames) as ImageFrame[]

/** Punto de interés de la foto, en porcentaje desde la esquina superior izquierda: lo que ningún recorte pierde. */
export type ImageFocus = { x: number; y: number }

/** Una versión publicada de la imagen, en WebP: la foto entera (`frame: null`) o uno de sus recortes. */
export type ImageVariant = { frame: ImageFrame | null; width: number; height: number; bytes: number }

/** Lo que responde el servicio al guardar una imagen; primero la foto entera y luego cada recorte, de menor a mayor. */
export type StoredImage = { id: string; variants: ImageVariant[] }

const id = '[0-9a-f]{16}'
const address = new RegExp(
  `^/[a-z]{2}/(?:[a-z0-9-]{1,200}-)?(${id})(?:-(${frameNames.join('|')}))?-([1-9][0-9]{1,3})\\.webp$`,
)

export const isImageId = (value: unknown): value is string =>
  typeof value === 'string' && new RegExp(`^${id}$`).test(value)

/** `/es/camino-inca-0123456789abcdef-1920.webp`; un recorte, `/es/camino-inca-0123456789abcdef-3x4-720.webp`. */
export const imagePath = (
  market: string,
  name: string,
  imageId: string,
  width: number,
  frame?: ImageFrame | null,
): string => `/${market}/${name ? `${name}-` : ''}${imageId}-${frame ? `${frame}-` : ''}${width}.webp`

/** La imagen, el recorte y el ancho que pide una dirección, o `null` si no es la de una imagen. */
export function readImagePath(path: string): { id: string; frame: ImageFrame | null; width: number } | null {
  const match = address.exec(path)
  return match ? { id: match[1], frame: (match[2] as ImageFrame | undefined) ?? null, width: Number(match[3]) } : null
}

const centered = (value: unknown) => (typeof value === 'number' && value >= 0 && value <= 100 ? value : 50)

/** Un punto de interés utilizable: lo que falta o no es un porcentaje queda en el centro. */
export const focusOf = (x: unknown, y: unknown): ImageFocus => ({ x: centered(x), y: centered(y) })

/**
 * La parte más grande de una imagen con una proporción dada, sin deformar nada. El punto de interés queda en el
 * mismo porcentaje del recorte, igual que hace `object-position` en la web.
 */
export function cropTo(width: number, height: number, ratio: number, focus: ImageFocus) {
  const cut = {
    width: Math.max(1, Math.min(width, Math.round(height * ratio))),
    height: Math.max(1, Math.min(height, Math.round(width / ratio))),
  }
  return {
    ...cut,
    left: Math.round(((width - cut.width) * focus.x) / 100),
    top: Math.round(((height - cut.height) * focus.y) / 100),
  }
}
