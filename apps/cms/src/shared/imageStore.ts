import { withoutTrailingSlash } from '@platform/kernel/env'
import { imagesAudience, readImagePath, removalOf, type ImageFocus, type StoredImage } from '@platform/kernel/images'
import { signBody } from '@platform/kernel/token'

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

/** Guarda una imagen, con sus recortes alrededor del punto de interés. `unsupported`: el archivo no es una imagen que se pueda publicar; `null`: el servicio falló. */
export async function storeImage(file: Buffer, focus: ImageFocus): Promise<StoredImage | 'unsupported' | null> {
  try {
    const response = await order(`?x=${focus.x}&y=${focus.y}`, 'POST', file, file)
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
