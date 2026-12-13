/** HU-00 · Identidad del frontend (RF-03b). Sin imports de Payload ni de servidor.
 *
 * El frontend la publica en `frontendIdentityPath` y el CMS la consulta al
 * registrar la URL del frontend de un sitio: declara qué `siteId` sirve ese
 * despliegue y bajo qué ruta base. Un mismo frontend puede servir varios sitios
 * (`/`, `/es/`, `/pt/`) o uno solo (un despliegue por mercado, ADR-002).
 *
 * La validación es estricta: cualquier tipo, versión o campo desconocido se
 * rechaza, para que una respuesta ajena nunca pase por un frontend de Illapa.
 *
 * HU-01 (RF-04): `frontendPagePath` es la única regla que compone la ruta
 * pública de una página (ruta base del sitio + ruta de la página). La usan el
 * frontend para enlazar y el CMS para abrir la página publicada.
 */
import { isSettingsPath } from './public-settings-v2.ts'

export const frontendIdentityKind = 'illapa-frontend'
export const frontendIdentityVersion = 1
/** Con barra final: el frontend usa `trailingSlash` y sin ella responde 308. */
export const frontendIdentityPath = '/api/identity/'
/** Tamaño máximo del cuerpo que un consumidor debe aceptar. */
export const frontendIdentityMaxBytes = 16 * 1024
export const frontendIdentityMaxSites = 64

export interface FrontendIdentitySiteV1 {
  /** Clave estable del sitio, la misma que `sites.siteId` en el CMS. */
  siteId: string
  /** Ruta bajo la que el frontend sirve el sitio: `/` o `/segmento/`. */
  basePath: string
}

export interface FrontendIdentityV1 {
  kind: typeof frontendIdentityKind
  version: typeof frontendIdentityVersion
  sites: FrontendIdentitySiteV1[]
}

const siteIdPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const basePathPattern = /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*$/

export const frontendBasePathMaxLength = 240
export const isFrontendBasePath = (value: unknown): value is string => typeof value === 'string' &&
  value.length <= frontendBasePathMaxLength && basePathPattern.test(value)

/** Primeros segmentos que el frontend reserva para sí: ahí nunca hay una página del CMS. */
const reservedSegments = new Set(['admin', 'api', 'qa', 'preview', 'public', '_next', '_vercel', 'robots.txt', 'sitemap.xml', 'favicon.ico'])

/** Ruta pública de la página `pathname` de un sitio servido bajo `basePath`.
 *
 * `null` si la ruta no es de una página (mal formada o reservada) o si el
 * resultado cae bajo la ruta base de otro sitio del mismo frontend
 * (`otherBasePaths`): la raíz `/` no sirve lo que cuelga de `/es/`. */
export function frontendPagePath(basePath: unknown, pathname: unknown, otherBasePaths: readonly string[] = []): string | null {
  if (!isFrontendBasePath(basePath) || !isSettingsPath(pathname)) return null
  const first = (pathname as string).split('/')[1]
  if (reservedSegments.has(first) || first.startsWith('sitemap')) return null
  const path = basePath + (pathname as string).slice(1)
  const shadowed = otherBasePaths.some(other => other !== basePath && other.startsWith(basePath) && path.startsWith(other))
  return shadowed ? null : path
}

function hasExactly(value: object, keys: readonly string[]) {
  const own = Object.keys(value)
  return own.length === keys.length && keys.every(key => own.includes(key))
}

function isSite(value: unknown): value is FrontendIdentitySiteV1 {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !hasExactly(value, ['siteId', 'basePath'])) return false
  const { siteId, basePath } = value as Record<string, unknown>
  return typeof siteId === 'string' && siteId.length <= 64 && siteIdPattern.test(siteId) &&
    isFrontendBasePath(basePath)
}

export function isFrontendIdentityV1(value: unknown): value is FrontendIdentityV1 {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !hasExactly(value, ['kind', 'version', 'sites'])) return false
  const { kind, version, sites } = value as Record<string, unknown>
  if (kind !== frontendIdentityKind || version !== frontendIdentityVersion) return false
  if (!Array.isArray(sites) || sites.length < 1 || sites.length > frontendIdentityMaxSites || !sites.every(isSite)) return false
  return new Set(sites.map(site => site.siteId)).size === sites.length
}
