/** HU-04 (RF-12) · Endpoints de la vista previa del borrador.
 *
 * - `GET /api/editorial/preview-link?siteId&id[&v]` — con sesión del CMS. Si el
 *   actor puede leer páginas de ese sitio, acuña un token de 5 minutos y
 *   redirige (303) a la web registrada del sitio. El marco y el enlace del panel
 *   apuntan aquí, así que cada carga acuña su propio token.
 * - `GET /api/editorial/preview-page?siteId` — sin sesión: lo llama la web,
 *   servidor a servidor, con el token en la cabecera. Vuelve a exigir que el
 *   actor del token conserve la capacidad y devuelve la última versión guardada.
 * - `GET /api/editorial/preview-image?token` — sin sesión: una variante de imagen
 *   firmada por la vista previa.
 *
 * Fuera del contrato público: no hay ruta bajo `/public` ni entrada en OpenAPI.
 * Un token ausente, alterado, caducado, de otro sitio o de un actor que ya no
 * tiene permiso recibe siempre el mismo 404, sin distinguir el motivo.
 */
import { sql } from '@payloadcms/db-postgres'
import { APIError, type Endpoint, type PayloadRequest } from 'payload'
import { imageVariants } from '../../../../../packages/contracts/public-content-v1.ts'
import {
  frontendPreviewPath, isPreviewPageV1, isPreviewTokenShape, previewImagePath, previewKind, previewTokenHeader, previewTokenParam,
  previewVersion, type PreviewPageV1,
} from '../../../../../packages/contracts/preview-v1.ts'
import { readAuthority } from '../../access/permissions'
import { readDraftPreview, readPreviewImage } from '../../public/preview'
import { PublicReadError } from '../../public/query'
import { activeSiteKey, isSiteKey } from '../activeSite'
import { preauthenticate } from '../authority.ts'
import { readSiteFrontend } from '../publishedUrl.ts'
import { previewExpiry, previewImageTtlSeconds, previewPageTtlSeconds, signPreview, verifyPreview } from './token.ts'

const privateHeaders = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: privateHeaders })
const notFound = () => json({ errors: [{ message: 'Vista previa no disponible.' }] }, 404)

function params(req: PayloadRequest, allowed: readonly string[], required: readonly string[]) {
  const values = new URL(req.url || '', 'http://localhost').searchParams
  if ([...values.keys()].some(key => !allowed.includes(key)) || allowed.some(key => values.getAll(key).length > 1) ||
    required.some(key => !values.has(key))) return null
  return values
}

function secret(req: PayloadRequest) {
  const value = req.payload.config.secret
  if (typeof value !== 'string' || value.length < 16) throw new APIError('Vista previa no configurada.', 503)
  return value
}

/** Con sesión: acuña el token y redirige a la web del sitio. */
async function previewLink(req: PayloadRequest): Promise<Response> {
  const fail = (message: string, status: number) => json({ errors: [{ message }] }, status)
  const denied = () => fail('Sin permiso para ver la vista previa de esta página o el sitio está archivado.', 403)
  try {
    await preauthenticate(req)
    const query = params(req, ['siteId', 'id', 'v'], ['siteId', 'id'])
    const siteId = query?.get('siteId') ?? ''
    const id = query?.get('id') ?? ''
    if (!query || !isSiteKey(siteId) || !/^[1-9]\d{0,15}$/.test(id) || (query.has('v') && !/^[1-9]\d{0,15}$/.test(query.get('v') ?? ''))) {
      return fail('Solicitud de vista previa inválida.', 400)
    }
    // La cookie de sitio activo solo puede estrechar: otra pestaña en otro sitio no abre este.
    const preference = activeSiteKey(req.headers.get('cookie'))
    if (preference && preference !== siteId) return denied()
    const found = await readAuthority(req, async (db, actor) => {
      const { rows: [row] } = await db.execute<{ site: number; status: string }>(sql`
        SELECT s.id AS site, s.status::text AS status FROM sites s
        JOIN editorial_resources r ON r.site_id=s.id AND r.collection='pages' AND r.document_id=${id}
        WHERE s.site_id=${siteId} AND illapa_has_site_capability(${actor}, s.id, 'pages.read') LIMIT 1`)
      return row ? { ...row, actor } : null
    })
    if (!found || found.status === 'archived') return denied()
    const frontend = await readSiteFrontend((text, values) => req.payload.db.pool.query(text, values) as never, found.site)
    const path = frontendPreviewPath(siteId)
    if (!frontend.url || !path) return fail('El sitio no tiene registrada la URL de su web: no se puede mostrar la vista previa.', 409)
    const token = signPreview(secret(req), { purpose: 'page', siteId, documentId: id, actorId: String(found.actor), exp: previewExpiry(previewPageTtlSeconds) })
    // `frontend.url` es un origen comprobado y guardado por HU-00: no hay destino elegido por quien llama.
    const target = new URL(path, frontend.url)
    if (target.origin !== frontend.url) return fail('La URL de la web del sitio no es válida.', 409)
    target.searchParams.set(previewTokenParam, token)
    return new Response(null, { status: 303, headers: { ...privateHeaders, Location: target.toString() } })
  } catch (error) {
    if (error instanceof APIError) return error.status === 503 ? fail(error.message, 503) : denied()
    req.payload.logger.error({ event: 'preview_link_failed' }, 'No se pudo preparar la vista previa')
    return fail('No se pudo preparar la vista previa.', 503)
  }
}

/** Sin sesión, con token: la última versión guardada, como DTO v2. */
async function previewPage(req: PayloadRequest): Promise<Response> {
  try {
    const query = params(req, ['siteId'], ['siteId'])
    const siteId = query?.get('siteId') ?? ''
    const token = req.headers.get(previewTokenHeader)
    if (!query || !isSiteKey(siteId) || !isPreviewTokenShape(token)) return notFound()
    const key = secret(req)
    const claims = verifyPreview(key, token, 'page')
    if (!claims || claims.siteId !== siteId) return notFound()
    // El token no congela la autorización: el actor debe seguir activo y con permiso ahora.
    const { rows } = await req.payload.db.pool.query(`SELECT 1 FROM sites s JOIN users u ON u.id = $2
      WHERE s.site_id = $1 AND s.status <> 'archived' AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)
        AND illapa_has_site_capability(u.id, s.id, 'pages.read')`, [siteId, Number(claims.actorId)])
    if (!rows.length) return notFound()
    const exp = previewExpiry(previewImageTtlSeconds)
    const sign = (mediaId: string, variant: string) => previewImagePath + '?' + new URLSearchParams({
      [previewTokenParam]: signPreview(key, { purpose: 'image', siteId, mediaId, variant, exp }) }).toString()
    let draft
    try {
      draft = await readDraftPreview(req.payload, siteId, claims.documentId, sign)
    } catch (error) {
      if (!(error instanceof PublicReadError)) throw error
      // El token es válido pero el borrador no se puede componer todavía (campos
      // obligatorios vacíos, medio retirado, plantilla sin publicación…).
      return json({ errors: [{ message: 'El borrador guardado todavía no se puede mostrar. Consulte el diagnóstico de publicación en el editor.' }] }, error.status === 503 ? 503 : 409)
    }
    const body: PreviewPageV1 = { kind: previewKind, version: previewVersion,
      draft: { documentId: claims.documentId, versionId: draft.versionId, state: draft.state },
      unpublishedMedia: draft.unpublishedMedia, page: draft.page }
    if (!isPreviewPageV1(body)) return json({ errors: [{ message: 'No se pudo generar la vista previa.' }] }, 503)
    return json(body)
  } catch (error) {
    if (error instanceof APIError && error.status !== 503) return notFound()
    req.payload.logger.error({ event: 'preview_page_failed' }, 'No se pudo generar la vista previa')
    return json({ errors: [{ message: 'No se pudo generar la vista previa.' }] }, 503)
  }
}

const imageHeaders = { ...privateHeaders, 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Type': 'image/webp',
  // La web del sitio está en otro origen y la muestra con <img>.
  'Cross-Origin-Resource-Policy': 'cross-origin' }

/** Sin sesión, con token de imagen. */
async function previewImage(req: PayloadRequest): Promise<Response> {
  const empty = (status: number) => new Response(null, { status, headers: imageHeaders })
  try {
    const query = params(req, [previewTokenParam], [previewTokenParam])
    const token = query?.get(previewTokenParam)
    if (!query || !isPreviewTokenShape(token)) return empty(404)
    const claims = verifyPreview(secret(req), token, 'image')
    if (!claims || !(imageVariants as readonly string[]).includes(claims.variant)) return empty(404)
    const bytes = await readPreviewImage(req.payload, claims.siteId, claims.mediaId, claims.variant)
    return new Response(req.method === 'HEAD' ? null : new Uint8Array(bytes), { headers: { ...imageHeaders, 'Content-Length': String(bytes.length) } })
  } catch (error) {
    return empty(error instanceof PublicReadError && error.status === 404 ? 404 : 503)
  }
}

export const previewEndpoints: Endpoint[] = [
  { path: '/editorial/preview-link', method: 'get', handler: previewLink },
  { path: '/editorial/preview-page', method: 'get', handler: previewPage },
  { path: '/editorial/preview-image', method: 'get', handler: previewImage },
]
