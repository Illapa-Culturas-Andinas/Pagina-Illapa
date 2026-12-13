import {
  isPreviewPageV1,
  isPreviewTokenShape,
  previewPagePath,
  previewTokenHeader,
  type PreviewPageV1,
} from '../../../../packages/contracts/preview-v1.ts'
import { getCmsOrigin } from './public-page-v2.ts'

export type { PreviewPageV1 }

/** HU-04 (RF-13) · Lectura de la vista previa de un borrador.
 *
 * La web no conoce el secreto del token: lo reenvía al CMS, servidor a servidor
 * y en una cabecera, y el CMS decide. Nunca se cachea.
 * - `expired`: el CMS no reconoce el token (ausente, alterado, caducado, de otro
 *   sitio o de alguien que ya no tiene permiso); no se distingue el motivo.
 * - `unavailable`: el token vale, pero el borrador guardado aún no se puede componer.
 */
export type PreviewRead =
  | { status: 'ready'; preview: PreviewPageV1 }
  | { status: 'expired' }
  | { status: 'unavailable' }
  | { status: 'failed' }

const requestTimeoutMs = 8000

export async function readPreviewPage(siteId: string, token: unknown): Promise<PreviewRead> {
  if (!isPreviewTokenShape(token)) return { status: 'expired' }
  const origin = getCmsOrigin()
  if (!origin || !siteId) return { status: 'failed' }
  try {
    const url = new URL(previewPagePath, origin)
    url.searchParams.set('siteId', siteId)
    const response = await fetch(url, {
      headers: { [previewTokenHeader]: token },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(requestTimeoutMs),
    })
    if (response.status === 404) return { status: 'expired' }
    if (response.status === 409) return { status: 'unavailable' }
    if (!response.ok) return { status: 'failed' }
    const payload: unknown = await response.json()
    if (isPreviewPageV1(payload) && payload.page.siteId === siteId) return { status: 'ready', preview: payload }
  } catch {
    // Los detalles de conexión y los cuerpos de error pueden contener datos privados.
  }
  return { status: 'failed' }
}
