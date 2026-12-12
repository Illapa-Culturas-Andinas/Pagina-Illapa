/** HU-04 (RF-12) · Token de la vista previa. Puro: sin Payload ni base de datos.
 *
 * `v1.<cuerpo>.<firma>`: el cuerpo es JSON en base64url y la firma, HMAC-SHA256
 * con el secreto de Payload y una etiqueta de dominio propia, para que un valor
 * firmado para otra cosa (p. ej. el cursor de listados) nunca sirva aquí. La
 * clave de atestación no interviene.
 *
 * Dos propósitos que no se intercambian:
 * - `page`: leer la última versión guardada de un documento de un sitio, en
 *   nombre de un actor cuya capacidad se vuelve a comprobar en cada lectura.
 * - `image`: leer una variante de un medio de un sitio.
 *
 * No fija versión ni es de un solo uso: lo acota su caducidad.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'

const domain = 'illapa/preview/v1'
/** Vida del token de página: lo que tarda la web en pedir la página al CMS, con holgura. */
export const previewPageTtlSeconds = 5 * 60
/** Las imágenes se piden después de pintar la página (carga diferida incluida). */
export const previewImageTtlSeconds = 15 * 60

export type PagePreviewClaims = { purpose: 'page'; siteId: string; documentId: string; actorId: string; exp: number }
export type ImagePreviewClaims = { purpose: 'image'; siteId: string; mediaId: string; variant: string; exp: number }
export type PreviewClaims = PagePreviewClaims | ImagePreviewClaims

const text = (value: unknown, pattern: RegExp): value is string => typeof value === 'string' && pattern.test(value)
const siteId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const numericId = /^[1-9]\d{0,15}$/
const variant = /^[a-z]{1,20}$/

function valid(claims: Record<string, unknown>): claims is PreviewClaims {
  if (typeof claims.exp !== 'number' || !Number.isSafeInteger(claims.exp) || claims.exp <= 0) return false
  if (!text(claims.siteId, siteId) || claims.siteId.length > 64) return false
  if (claims.purpose === 'page') return Object.keys(claims).length === 5 && text(claims.documentId, numericId) && text(claims.actorId, numericId)
  if (claims.purpose === 'image') return Object.keys(claims).length === 5 && text(claims.mediaId, numericId) && text(claims.variant, variant)
  return false
}

const signature = (secret: string, body: string) => createHmac('sha256', secret).update(JSON.stringify([domain, body])).digest()

function assertSecret(secret: string) {
  if (typeof secret !== 'string' || secret.length < 16) throw new Error('Secreto de vista previa no disponible.')
}

export function signPreview(secret: string, claims: PreviewClaims): string {
  assertSecret(secret)
  if (!valid({ ...claims })) throw new Error('Datos de vista previa no válidos.')
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url')
  return `v1.${body}.${signature(secret, body).toString('base64url')}`
}

/** Los datos firmados si el token es íntegro, del propósito pedido y no ha caducado; si no, `null`. */
export function verifyPreview<P extends PreviewClaims['purpose']>(secret: string, token: unknown, purpose: P, nowMs = Date.now()): Extract<PreviewClaims, { purpose: P }> | null {
  assertSecret(secret)
  if (typeof token !== 'string' || token.length > 1024) return null
  const parts = token.split('.')
  if (parts.length !== 3 || parts[0] !== 'v1') return null
  const [, body, sent] = parts
  const actual = Buffer.from(sent, 'base64url')
  // Rechaza codificaciones equivalentes: solo vale la forma que se emitió.
  if (actual.length !== 32 || actual.toString('base64url') !== sent) return null
  if (!timingSafeEqual(actual, signature(secret, body))) return null
  const raw = Buffer.from(body, 'base64url')
  if (raw.toString('base64url') !== body) return null
  let claims: unknown
  try { claims = JSON.parse(raw.toString('utf8')) } catch { return null }
  if (!claims || typeof claims !== 'object' || Array.isArray(claims) || !valid(claims as Record<string, unknown>)) return null
  const checked = claims as PreviewClaims
  if (checked.purpose !== purpose || checked.exp * 1000 <= nowMs) return null
  return checked as Extract<PreviewClaims, { purpose: P }>
}

export const previewExpiry = (ttlSeconds: number, nowMs = Date.now()) => Math.floor(nowMs / 1000) + ttlSeconds
