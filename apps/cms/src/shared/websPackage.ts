import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import type { Endpoint } from 'payload'
import { json } from './http.ts'
import { imagesPublicUrl } from './images.ts'
import { isPlatformReader } from './rateLimit.ts'

/**
 * La versión de las webs para un alojamiento aparte, que la baja él mismo (infrastructure/hosting/update.sh).
 * El despliegue deja el paquete en WEBS_PACKAGE_DIR; sin esa carpeta estas rutas no existen. Solo responde a
 * las webs de la plataforma, con el secreto que ya usan para leer del CMS. Ese secreto lo recibe el alojamiento
 * cifrado para su clave: es lo único que se entrega sin identificarse.
 */
type Release = { version: string; sha256: string }

const valid = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/

export async function currentRelease(directory = process.env.WEBS_PACKAGE_DIR): Promise<Release | null> {
  if (!directory) return null
  try {
    const { version, sha256 } = JSON.parse(await readFile(path.join(directory, 'release.json'), 'utf8')) as Release
    return valid.test(version) && /^[0-9a-f]{64}$/.test(sha256) ? { version, sha256 } : null
  } catch {
    return null
  }
}

/** GET /api/webs/release — la versión desplegada, la suma de su paquete y la dirección del servicio de imágenes. */
const release: Endpoint = {
  path: '/webs/release',
  method: 'get',
  handler: async req => {
    const current = isPlatformReader(req.headers) ? await currentRelease() : null
    // De dónde salen las imágenes: las webs solo admiten los orígenes que conocen.
    return current ? json({ ...current, images: imagesPublicUrl() ?? '' }) : json({ error: 'not_found' }, 404)
  },
}

/** GET /api/webs/package — el paquete de esa versión. */
const download: Endpoint = {
  path: '/webs/package',
  method: 'get',
  handler: async req => {
    const current = isPlatformReader(req.headers) ? await currentRelease() : null
    if (!current) return json({ error: 'not_found' }, 404)
    const file = path.join(process.env.WEBS_PACKAGE_DIR!, `webs-${current.version}.tar.gz`)
    const size = await stat(file).then(
      found => found.size,
      () => null,
    )
    if (size === null) return json({ error: 'not_found' }, 404)
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
      headers: { 'Content-Type': 'application/gzip', 'Content-Length': String(size), 'Cache-Control': 'no-store' },
    })
  },
}

/** GET /api/webs/access — los secretos del alojamiento, que solo abre su clave privada. */
const access: Endpoint = {
  path: '/webs/access',
  method: 'get',
  handler: async () => {
    const directory = process.env.WEBS_PACKAGE_DIR
    const sealed = directory ? await readFile(path.join(directory, 'access'), 'utf8').catch(() => null) : null
    return sealed
      ? new Response(sealed, { headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } })
      : json({ error: 'not_found' }, 404)
  },
}

export const websEndpoints: Endpoint[] = [release, download, access]
