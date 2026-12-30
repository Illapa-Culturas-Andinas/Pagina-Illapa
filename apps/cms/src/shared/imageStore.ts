import { withoutTrailingSlash } from '@platform/kernel/env'
import { imagesAudience, removalOf, type StoredImage } from '@platform/kernel/images'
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
