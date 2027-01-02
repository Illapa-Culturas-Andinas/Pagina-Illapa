import type { Image, Link, SiteLocale, Titled } from '@platform/contracts/content'
import type { Media } from '../../payload-types.ts'
import { focusOf } from '@platform/kernel/images'
import { imageSlots, type ImageSlot, type Shape, type Slot } from '../../shared/imageSlots.ts'
import { fitting, publishedVariants } from '../../shared/images.ts'
import { safeUrl } from './richText.ts'

/** Lectura segura de los valores que guarda el panel: lo vacío o mal formado no sale del CMS. */

/** Para quién se proyecta: el idioma del sitio y si es una vista previa (admite borradores). */
export type Context = { locale: SiteLocale; draft?: boolean }

export const str = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined)
export const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
export const list = <T>(value: readonly T[] | null | undefined): T[] => (Array.isArray(value) ? [...value] : [])

type Upload = number | Media | null | undefined

type Source = Omit<Image, 'alt' | 'title' | 'focus' | 'small'>

/**
 * Los archivos de una imagen para un hueco. Con dirección de origen (https), la web la pide allí y no al CMS; si
 * está en el servicio de imágenes, el recorte de ese hueco en su dirección de este mercado (sin él, la foto entera).
 */
function sourceOf(media: Media, { locale }: Context, { frame, width }: Shape, stored: Slot['stored']) {
  const origin = str(media.sourceUrl)
  if (origin?.startsWith('https://')) return { url: origin, width: media.width ?? 0, height: media.height ?? 0 }
  const cut = publishedVariants(media, locale, frame)
  const published = cut.length ? cut : publishedVariants(media, locale)
  const best = fitting(published, width)
  if (best) {
    const variants = published.filter(variant => variant.width <= best.width)
    return {
      url: best.url,
      width: best.width,
      height: best.height,
      variants: variants.map(variant => ({ url: variant.url, width: variant.width })),
    }
  }
  const file = media.sizes?.[stored]?.url ? media.sizes[stored] : media
  return file.url ? { url: file.url, width: file.width ?? 0, height: file.height ?? 0 } : undefined
}

/** Proporción de una imagen, sin las diferencias de redondeo entre sus anchos. */
const shapeOf = ({ width, height }: Source) => (width / height).toFixed(1)

/**
 * Imagen para un hueco de la plantilla, con el texto alternativo del idioma del sitio; si falta, el general.
 * Donde el móvil muestra otra forma lleva también esa versión: la foto elegida para él o, sin ella, la misma
 * recortada.
 */
export function image(media: Upload, context: Context, slot: ImageSlot, smallMedia?: Upload): Image | undefined {
  if (!media || typeof media !== 'object') return undefined
  const { wide, small, stored }: Slot = imageSlots[slot]
  const source: Source | undefined = sourceOf(media, context, wide, stored)
  if (!source) return undefined
  const title = str(media.titles?.[context.locale])
  const focus = focusOf(media.focalX, media.focalY)
  const own = smallMedia && typeof smallMedia === 'object' ? smallMedia : undefined
  const other = small && sourceOf(own ?? media, context, small, stored)
  return {
    ...source,
    alt: str(media.altTranslations?.[context.locale]) ?? media.alt ?? '',
    ...(title ? { title } : {}),
    ...(focus.x === 50 && focus.y === 50 ? {} : { focus }),
    ...(other && (own || shapeOf(other) !== shapeOf(source)) ? { small: other } : {}),
  }
}

export const images = (value: readonly Upload[] | null | undefined, context: Context, slot: ImageSlot) =>
  list(value).flatMap(item => image(item, context, slot) ?? [])

export function link(value: { label?: string | null; url?: string | null } | null | undefined): Link | undefined {
  const label = str(value?.label)
  const url = safeUrl(value?.url)
  return label && url ? { label, url } : undefined
}

export const links = (value: readonly { label?: string | null; url?: string | null }[] | null | undefined) =>
  list(value).flatMap(item => link(item) ?? [])

export const lines = (value: readonly { text?: string | null }[] | null | undefined) =>
  list(value).flatMap(row => str(row.text) ?? [])

export const titled = (block: { kicker?: string | null; heading?: string | null }): Titled => ({
  kicker: str(block.kicker),
  heading: str(block.heading),
})
