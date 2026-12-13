import { publicPaths, type Image, type PreviewPage, type PublicPage, type PublicSite } from '../../../../packages/contracts/content.ts'

/**
 * Único punto de contacto con el CMS: tres lecturas del contrato público. La web no
 * conoce el esquema interno del CMS ni su base de datos.
 */
const base = () => (process.env.CMS_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '')

async function read<T>(path: string, query: Record<string, string>): Promise<T | null> {
  try {
    const response = await fetch(`${base()}${path}?${new URLSearchParams(query)}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`CMS ${response.status}`)
    return await response.json() as T
  } catch (error) {
    // Sin CMS no hay página que mostrar: se registra y la ruta responde como no disponible.
    console.error(`[cms] ${path}: ${error instanceof Error ? error.message : 'error'}`)
    throw new CmsUnavailable()
  }
}
export class CmsUnavailable extends Error {}

export const getSite = (siteId: string) => read<PublicSite>(publicPaths.site, { site: siteId })
export const getPage = (siteId: string, path: string) => read<PublicPage>(publicPaths.page, { site: siteId, path })
export const getPreview = (id: string, token: string) => read<PreviewPage>(publicPaths.preview, { id, token })

/** Las imágenes llegan con ruta relativa al CMS. */
export const imageSrc = (image: Image) => image.url.startsWith('/') ? `${base()}${image.url}` : image.url
