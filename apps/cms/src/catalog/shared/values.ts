import type { Image, Link, SiteLocale, Titled } from '@platform/contracts/content'
import type { Media } from '../../payload-types.ts'
import { safeUrl } from './richText.ts'

/** Lectura segura de los valores que guarda el panel: lo vacío o mal formado no sale del CMS. */

/** Para quién se proyecta: el idioma del sitio y si es una vista previa (admite borradores). */
export type Context = { locale: SiteLocale; draft?: boolean }

export const str = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined)
export const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
export const list = <T>(value: readonly T[] | null | undefined): T[] => (Array.isArray(value) ? [...value] : [])

type Upload = number | Media | null | undefined

/** Imagen con el texto alternativo del idioma del sitio; si falta, el general. Con dirección de
 * origen (https), la web la pide allí y no al CMS. */
export function image(media: Upload, context: Context, size: 'card' | 'large' = 'large'): Image | undefined {
  if (!media || typeof media !== 'object') return undefined
  const alt = str(media.altTranslations?.[context.locale]) ?? media.alt ?? ''
  const source = str(media.sourceUrl)
  if (source?.startsWith('https://')) return { url: source, alt, width: media.width ?? 0, height: media.height ?? 0 }
  const sized = media.sizes?.[size]?.url ? media.sizes[size] : media
  return sized.url ? { url: sized.url, alt, width: sized.width ?? 0, height: sized.height ?? 0 } : undefined
}

export const images = (
  value: readonly Upload[] | null | undefined,
  context: Context,
  size: 'card' | 'large' = 'large',
) => list(value).flatMap(item => image(item, context, size) ?? [])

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
