import { withoutTrailingSlash } from '@platform/kernel/env'
import {
  imagePath,
  imagesAudience,
  isImageId,
  readImagePath,
  removalOf,
  type ImageVariant,
  type StoredImage,
} from '@platform/kernel/images'
import { signBody } from '@platform/kernel/token'
import type { SiteLocale } from '@platform/contracts/content'
import { slugFrom, slugify } from './paths.ts'

/**
 * Relación del CMS con el servicio de imágenes (`apps/images`), que guarda los archivos, los redimensiona
 * y los sirve. El CMS decide con qué dirección, texto y título se muestra cada imagen en cada mercado.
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
}

/**
 * Una orden al servicio, firmada para ese contenido exacto. Espera menos de lo que la base deja abierta
 * una transacción parada (60 segundos): guardar una imagen ocurre dentro de una.
 */
async function order(path: string, method: string, signed: string | Buffer, body?: Buffer): Promise<Response> {
  const base = withoutTrailingSlash(process.env.IMAGES_SERVICE_URL ?? '')
  const token = signBody(signed, process.env.PLATFORM_TOKEN_SECRET ?? '', imagesAudience, 'cms')
  return fetch(`${base}/v1/images${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/octet-stream' } : {}) },
    body: body ? new Uint8Array(body) : undefined,
    signal: AbortSignal.timeout(50_000),
  })
}

/** Guarda una imagen. `unsupported`: el archivo no es una imagen que se pueda publicar; `null`: el servicio falló. */
export async function storeImage(file: Buffer): Promise<StoredImage | 'unsupported' | null> {
  try {
    const response = await order('', 'POST', file, file)
    if (response.status === 413 || response.status === 422) return 'unsupported'
    return response.ok ? ((await response.json()) as StoredImage) : null
  } catch {
    return null
  }
}

/** Borra una imagen; `false` si el servicio no respondió. */
export const removeImage = (id: string): Promise<boolean> =>
  order(`/${id}`, 'DELETE', removalOf(id)).then(
    response => response.ok,
    () => false,
  )

/** Una imagen publicada, leída del servicio por la red interna. Fuera de los buscadores: tienen la otra dirección. */
export async function publishedImage(path: string, signal?: AbortSignal): Promise<Response> {
  const headers = new Headers({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' })
  if (!readImagePath(path)) return new Response(null, { status: 404, headers })
  try {
    const image = await fetch(`${withoutTrailingSlash(process.env.IMAGES_SERVICE_URL ?? '')}${path}`, { signal })
    if (!image.ok) return new Response(null, { status: image.status === 404 ? 404 : 502, headers })
    for (const name of ['Content-Type', 'Content-Length', 'Cache-Control', 'Cross-Origin-Resource-Policy']) {
      const value = image.headers.get(name)
      if (value) headers.set(name, value)
    }
    return new Response(image.body, { headers })
  } catch {
    return new Response(null, { status: 502, headers })
  }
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
 * Las versiones publicadas de una imagen, de menor a mayor, con su dirección en un mercado. Vacía si la
 * imagen no está en el servicio.
 */
export function publishedVariants(image: ImageRecord, locale: SiteLocale): (ImageVariant & { url: string })[] {
  const base = imagesPublicUrl()
  const { imageId, variants } = image
  if (!base || !isImageId(imageId) || !Array.isArray(variants)) return []
  const name = image.urlNames?.[locale] || slugify(image.altTranslations?.[locale] || image.alt || '')
  return (variants as ImageVariant[]).map(variant => ({
    ...variant,
    url: `${base}${imagePath(locale, name, imageId, variant.width)}`,
  }))
}

/** La mayor versión que no pasa de `width`; si todas pasan, la más pequeña. */
export const fitting = <Variant extends { width: number }>(variants: Variant[], width: number): Variant | undefined =>
  variants.filter(variant => variant.width <= width).at(-1) ?? variants[0]
