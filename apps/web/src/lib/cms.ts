import { publicPaths, type PageNotFound, type PreviewPage, type PublicPage, type PublicPaths, type PublicSite } from '../../../../packages/contracts/content.ts'

/**
 * Único punto de contacto con el CMS: las lecturas del contrato público. La web no
 * conoce el esquema interno del CMS ni su base de datos.
 */
const base = () => (process.env.CMS_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '')
export class CmsUnavailable extends Error {}

async function request(path: string, query: Record<string, string>): Promise<{ status: number; body: unknown }> {
  try {
    const response = await fetch(`${base()}${path}?${new URLSearchParams(query)}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (!response.ok && response.status !== 404) throw new Error(`CMS ${response.status}`)
    return { status: response.status, body: await response.json().catch(() => null) }
  } catch (error) {
    // Sin CMS no hay página que mostrar: se registra y la ruta responde como no disponible.
    console.error(`[cms] ${path}: ${error instanceof Error ? error.message : 'error'}`)
    throw new CmsUnavailable()
  }
}
const read = async <T>(path: string, query: Record<string, string>) => {
  const { status, body } = await request(path, query)
  return status === 200 ? body as T : null
}

export const getSite = (siteId: string) => read<PublicSite>(publicPaths.site, { site: siteId })
export const getPreview = (id: string, token: string, order?: string) => read<PreviewPage>(publicPaths.preview, { id, token, ...(order ? { order } : {}) })
export const getPaths = (siteId: string) => read<PublicPaths>(publicPaths.paths, { site: siteId })

/** La página publicada; o, si la ruta cambió, a dónde redirigir; o nada. */
export async function getPage(siteId: string, path: string): Promise<{ page: PublicPage } | { redirect: string } | null> {
  const { status, body } = await request(publicPaths.page, { site: siteId, path })
  if (status === 200) return { page: body as PublicPage }
  const redirect = (body as PageNotFound | null)?.redirect
  return redirect ? { redirect } : null
}
