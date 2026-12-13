/** HU-04 · Vista previa del borrador (RF-12, RF-13). Sin imports de Payload ni de servidor.
 *
 * Frontera entre el CMS y la web para la vista previa:
 *
 * 1. El editor abre `previewLinkPath` en el CMS (con sesión). El CMS acuña un
 *    token firmado y de corta duración y redirige a la web:
 *    `<web>/preview/<siteId>/?token=…`.
 * 2. La web no conoce el secreto: reenvía el token al CMS en la cabecera
 *    `previewTokenHeader` de `previewPagePath` y recibe un `PreviewPageV1`.
 * 3. Las imágenes del borrador llegan como URLs relativas a `previewImagePath`,
 *    firmadas una a una por el CMS.
 *
 * La página viaja como la misma DTO v2 de lo publicado, para que la web la
 * renderice con los mismos componentes. Nada de esto forma parte del contrato
 * público ni de su OpenAPI.
 */
import { isPublicPageV2, type PublicPageV2 } from './public-page-v2.ts'

export const previewKind = 'illapa-preview'
export const previewVersion = 1

/** Rutas del CMS (endpoints de Payload bajo `/api`). */
export const previewLinkPath = '/api/editorial/preview-link'
export const previewPagePath = '/api/editorial/preview-page'
export const previewImagePath = '/api/editorial/preview-image'

/** Cabecera con la que la web reenvía el token al CMS. */
export const previewTokenHeader = 'x-illapa-preview-token'
/** Parámetro con el que el CMS entrega el token a la web y firma las imágenes. */
export const previewTokenParam = 'token'
/** Primer segmento que la web reserva para la vista previa. */
export const previewSegment = 'preview'

export const previewTokenMaxLength = 1024
const tokenShape = /^v1\.[A-Za-z0-9_-]{1,900}\.[A-Za-z0-9_-]{43}$/
/** Solo la forma: la firma y la caducidad las comprueba el CMS. */
export const isPreviewTokenShape = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= previewTokenMaxLength && tokenShape.test(value)

const siteIdPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
/** Ruta de la web que muestra la vista previa de un sitio; `null` si la clave no es válida. */
export function frontendPreviewPath(siteId: unknown): string | null {
  return typeof siteId === 'string' && siteId.length <= 64 && siteIdPattern.test(siteId) ? `/${previewSegment}/${siteId}/` : null
}

export interface PreviewPageV1 {
  kind: typeof previewKind
  version: typeof previewVersion
  /** Versión guardada que se muestra. */
  draft: { documentId: string; versionId: string; state: string }
  /** Medios que la página usa y que aún no están publicados. */
  unpublishedMedia: number
  page: PublicPageV2
}

const idText = (value: unknown) => typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value)

export function isPreviewPageV1(value: unknown): value is PreviewPageV1 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const keys = Object.keys(value)
  if (keys.length !== 5 || !['kind', 'version', 'draft', 'unpublishedMedia', 'page'].every(key => keys.includes(key))) return false
  const { kind, version, draft, unpublishedMedia, page } = value as Record<string, unknown>
  if (kind !== previewKind || version !== previewVersion) return false
  if (!draft || typeof draft !== 'object' || Array.isArray(draft) || Object.keys(draft).length !== 3) return false
  const { documentId, versionId, state } = draft as Record<string, unknown>
  if (!idText(documentId) || !idText(versionId) || typeof state !== 'string' || state.length > 40) return false
  if (typeof unpublishedMedia !== 'number' || !Number.isInteger(unpublishedMedia) || unpublishedMedia < 0 || unpublishedMedia > 1000) return false
  return isPublicPageV2(page)
}
