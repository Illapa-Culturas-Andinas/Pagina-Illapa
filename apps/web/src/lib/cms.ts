import {
  publicPaths,
  type PageNotFound,
  type PreviewPage,
  type PublicPage,
  type PublicPaths,
  type PublicSite,
} from '@platform/contracts/content'
import { cache } from 'react'
import { cmsBaseUrl, siteId } from './site'

/**
 * Único punto de contacto con el CMS: las lecturas del contrato público. La web no
 * conoce el esquema interno del CMS ni su base de datos.
 */
/** Segundos que una lectura publicada se reutiliza antes de volver a pedirla al CMS. */
const cacheSeconds = () => Math.max(0, Number(process.env.CMS_CACHE_SECONDS ?? 60) || 0)
/** Etiqueta de todo lo leído del CMS: el CMS pide descartarla cuando publica (api/revalidate). */
export const cmsCacheTag = 'cms'
export class CmsUnavailable extends Error {}

async function request(
  path: string,
  query: Record<string, string>,
  fresh = false,
): Promise<{ status: number; body: unknown }> {
  try {
    const seconds = fresh ? 0 : cacheSeconds()
    const response = await fetch(`${cmsBaseUrl()}${path}?${new URLSearchParams(query)}`, {
      signal: AbortSignal.timeout(8000),
      // La web se identifica ante el CMS: su límite público es para visitantes, no para ella.
      ...(process.env.CMS_READER_SECRET ? { headers: { 'X-Platform-Reader': process.env.CMS_READER_SECRET } } : {}),
      ...(seconds ? { next: { revalidate: seconds, tags: [cmsCacheTag] } } : { cache: 'no-store' as const }),
    })
    if (!response.ok && response.status !== 404) throw new Error(`CMS ${response.status}`)
    return { status: response.status, body: await response.json().catch(() => null) }
  } catch (error) {
    // Sin CMS no hay página que mostrar: se registra y la ruta responde como no disponible.
    console.error(`[cms] ${path}: ${error instanceof Error ? error.message : 'error'}`)
    throw new CmsUnavailable()
  }
}
const read = async <T>(path: string, query: Record<string, string>, fresh = false) => {
  const { status, body } = await request(path, query, fresh)
  return status === 200 ? (body as T) : null
}

export const getSite = () => read<PublicSite>(publicPaths.site, { site: siteId() })
export const getPaths = () => read<PublicPaths>(publicPaths.paths, { site: siteId() })
/** La vista previa nunca se cachea: muestra el borrador tal como se acaba de guardar. */
export const getPreview = (id: string, token: string, order?: string) =>
  read<PreviewPage>(publicPaths.preview, { id, token, ...(order ? { order } : {}) }, true)

/**
 * La página publicada; o, si la ruta cambió, a dónde redirigir; o nada. Se lee una vez por visita, aunque
 * la pidan los metadatos y la página: el CMS cuenta cuántas veces se pide una dirección que no existe.
 */
export const getPage = cache(async function getPage(
  path: string,
  page = 1,
): Promise<{ page: PublicPage } | { redirect: string } | null> {
  const { status, body } = await request(publicPaths.page, {
    site: siteId(),
    path,
    ...(page > 1 ? { page: String(page) } : {}),
  })
  if (status === 200) return { page: body as PublicPage }
  const redirect = (body as PageNotFound | null)?.redirect
  return redirect ? { redirect } : null
})
