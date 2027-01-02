import { withoutTrailingSlash } from '@platform/kernel/env'
import { imagePath, isImageId, type ImageFrame, type ImageVariant } from '@platform/kernel/images'
import type { SiteLocale } from '@platform/contracts/content'
import { slugFrom, slugify } from './paths.ts'

/**
 * Relación del CMS con el servicio de imágenes (`apps/images`), que guarda los archivos, los redimensiona
 * y los sirve. El CMS decide con qué dirección, texto y título se muestra cada imagen en cada mercado.
 *
 * El catálogo de componentes usa este archivo y llega al navegador del panel: aquí no puede entrar nada de
 * Node. Las órdenes firmadas al servicio están en `imageStore.ts`.
 */

/** Dirección pública del servicio; `null` si no está configurado y las imágenes se guardan en el CMS. */
export const imagesPublicUrl = () => withoutTrailingSlash(process.env.IMAGES_PUBLIC_URL ?? '') || null

type Texts = Partial<Record<SiteLocale, string | null>> | null

/** Lo que la biblioteca sabe de una imagen y hace falta para publicarla. */
export type ImageRecord = {
  alt?: string | null
  altTranslations?: Texts
  urlNames?: Texts
  imageId?: string | null
  variants?: unknown
  focalX?: number | null
  focalY?: number | null
}

/**
 * Nombre de la imagen en la dirección de cada mercado. Lo escrito a mano se respeta; si falta, sale del texto
 * alternativo de ese idioma y ya no cambia con él, para no mover una dirección que los buscadores conocen.
 */
export function urlNames(names: Texts | undefined, alts: Texts | undefined): Record<SiteLocale, string | null> {
  const name = (locale: SiteLocale) => slugFrom(names?.[locale]?.trim(), alts?.[locale]) || null
  return { en: name('en'), es: name('es'), pt: name('pt') }
}

/**
 * Las versiones publicadas de una imagen, de menor a mayor, con su dirección en un mercado: las de la foto
 * entera o las de un recorte. Vacía si la imagen no está en el servicio o no tiene ese recorte.
 */
export function publishedVariants(
  image: ImageRecord,
  locale: SiteLocale,
  frame: ImageFrame | null = null,
): (ImageVariant & { url: string })[] {
  const base = imagesPublicUrl()
  const { imageId, variants } = image
  if (!base || !isImageId(imageId) || !Array.isArray(variants)) return []
  const name = image.urlNames?.[locale] || slugify(image.altTranslations?.[locale] || image.alt || '')
  return (variants as ImageVariant[])
    .filter(variant => (variant.frame ?? null) === frame)
    .map(variant => ({ ...variant, url: `${base}${imagePath(locale, name, imageId, variant.width, frame)}` }))
}

/** La mayor versión que no pasa de `width`; si todas pasan, la más pequeña. */
export const fitting = <Variant extends { width: number }>(variants: Variant[], width: number): Variant | undefined =>
  variants.filter(variant => variant.width <= width).at(-1) ?? variants[0]
