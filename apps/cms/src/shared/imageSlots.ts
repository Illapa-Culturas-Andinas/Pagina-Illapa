import { cropTo, focusOf, imageFrames, type ImageFrame } from '@platform/kernel/images'

/**
 * Los huecos de foto de las plantillas de la web: qué forma y qué ancho necesita cada uno. Es lo que hace que el
 * CMS elija el recorte justo, y lo que el panel enseña junto a cada campo. Lo usan el servidor y el navegador.
 *
 * Al cambiar en la web la forma de un hueco, se cambia aquí; una forma nueva, además, en `imageFrames`.
 */
export type Shape = { frame: ImageFrame | null; width: number }
export type Slot = {
  /** Lo que se ve en pantallas grandes; sin recorte (`frame: null`), la foto entera. */
  wide: Shape
  /** En pantallas chicas, cuando el hueco tiene otra forma. */
  small?: Shape
  /** Versión que se usa mientras la imagen no esté en el servicio de imágenes. */
  stored: 'card' | 'large'
}

export const imageSlots = {
  /** Imagen suelta y la que se comparte en redes: la foto entera. */
  full: { wide: { frame: null, width: 1920 }, stored: 'large' },
  /** Logotipos: nunca se recortan. */
  logo: { wide: { frame: null, width: 720 }, stored: 'card' },
  hero: { wide: { frame: '2x1', width: 1920 }, small: { frame: '3x4', width: 1080 }, stored: 'large' },
  banner: { wide: { frame: '2x1', width: 1920 }, small: { frame: '1x1', width: 720 }, stored: 'large' },
  card: { wide: { frame: '3x2', width: 1200 }, stored: 'card' },
  /** Mosaico con el texto sobre la foto: en el móvil, cada foto es alta. */
  mosaic: { wide: { frame: '3x2', width: 1200 }, small: { frame: '3x4', width: 1080 }, stored: 'card' },
  gallery: { wide: { frame: '3x4', width: 1080 }, stored: 'large' },
  /** Retratos y miniaturas redondas. */
  portrait: { wide: { frame: '1x1', width: 480 }, stored: 'card' },
} as const satisfies Record<string, Slot>

export type ImageSlot = keyof typeof imageSlots

/** Medida ideal de un hueco, en píxeles; de la foto entera solo importa el ancho. */
export const idealSize = ({ frame, width }: Shape) => ({
  width,
  height: frame ? Math.round(width / imageFrames[frame].ratio) : undefined,
})

type Photo = { width?: number | null; height?: number | null; focalX?: number | null; focalY?: number | null }

/** Lo que queda de una foto en un hueco, y si es tan pequeña que se verá borrosa (menos del 60 % del ideal). */
export function fitIn({ width, height, focalX, focalY }: Photo, { frame, width: ideal }: Shape) {
  if (!width || !height) return null
  const cut = frame ? cropTo(width, height, imageFrames[frame].ratio, focusOf(focalX, focalY)) : { width, height }
  return { width: cut.width, height: cut.height, small: cut.width < ideal * 0.6 }
}
