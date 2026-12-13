/** HU-00 (RF-03, RF-03b) · Comprobación de la web de un sitio.
 *
 * Antes de guardar la «URL del frontend» de un sitio, el CMS consulta la
 * identidad que ese frontend publica (`packages/contracts/frontend-identity-v1.ts`)
 * y exige que declare servir ese mismo `siteId`.
 *
 * Reglas, todas del lado del servidor:
 * - Solo el origen (esquema, host y puerto): sin ruta, consulta, fragmento ni
 *   credenciales. La ruta base de cada sitio la declara el frontend y la
 *   comprobación la devuelve (HU-01) para guardarla junto a la URL.
 * - `http` solo para direcciones locales (`localhost`, `127.0.0.1`, `[::1]`);
 *   los dominios exigen `https`. Las demás IP literales se rechazan.
 * - Una sola petición GET con límite de tiempo y de tamaño, sin seguir
 *   redirecciones. El contenido remoto nunca forma parte del resultado.
 * - Límite conocido: no se resuelve el DNS, así que un dominio `https` que
 *   apunte a una IP privada no se filtra. Solo quien tiene `sites.manage`
 *   provoca la consulta y nunca se muestra contenido remoto.
 * - `ILLAPA_LOCAL_FRONTEND_HOST` (CMS en Docker: `host.docker.internal`)
 *   sustituye solo el host de las direcciones locales, conserva el puerto y se
 *   usa únicamente para esta consulta: se guarda la URL que usa el navegador.
 *
 * Sin imports de Payload: los hooks de `collections/Sites.ts` traducen el
 * resultado a errores de la API.
 */
import {
  frontendIdentityMaxBytes, frontendIdentityPath, isFrontendIdentityV1,
} from '../../../../packages/contracts/frontend-identity-v1.ts'

export const frontendCheckTimeoutMs = 5000
export const frontendUrlMaxLength = 300

export type FrontendCheckReason = 'formato' | 'configuracion' | 'no-responde' | 'no-es-illapa' | 'otro-sitio'
export type FrontendCheckFailure = { ok: false; reason: FrontendCheckReason; message: string }
export type FrontendOriginResult = { ok: true; origin: string } | FrontendCheckFailure
/** HU-01: `basePath` es la ruta bajo la que esa web declara servir el sitio (`/`, `/es/`). */
export type FrontendCheckResult = { ok: true; origin: string; basePath: string } | FrontendCheckFailure

type Options = {
  env?: Record<string, string | undefined>
  fetch?: typeof globalThis.fetch
  timeoutMs?: number
}

const localHosts = new Set(['localhost', '127.0.0.1', '[::1]'])
const originInput = /^(https?):\/\/[^\s/?#@\\]+\/?$/i
const domain = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const ipv4 = /^[0-9]+(?:\.[0-9]+){3}$/
const hostName = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/

const failure = (reason: FrontendCheckReason, message: string): FrontendCheckFailure => ({ ok: false, reason, message })
const format = (message: string) => failure('formato', message)

/** El origen normalizado que se guarda, o el motivo por el que no se admite. */
export function normalizeFrontendOrigin(value: unknown): FrontendOriginResult {
  const general = 'Indique solo el origen de la web, por ejemplo https://www.ejemplo.com o http://localhost:3000.'
  if (typeof value !== 'string') return format(general)
  const input = value.trim()
  if (!input || input.length > frontendUrlMaxLength) return format(general)
  if (!originInput.test(input)) {
    return format('La URL del frontend admite solo el origen (http o https, host y puerto), sin ruta, consulta, fragmento ni credenciales.')
  }
  let url: URL
  try { url = new URL(input) } catch { return format(general) }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return format(general)
  const host = url.hostname
  if (localHosts.has(host)) return { ok: true, origin: url.origin }
  if (host.startsWith('[') || ipv4.test(host)) {
    return format('No se admiten direcciones IP, salvo las locales 127.0.0.1 y [::1]. Indique el dominio de la web.')
  }
  if (!domain.test(host)) return format('Indique un dominio completo, por ejemplo https://www.ejemplo.com.')
  if (url.protocol !== 'https:') return format('Los dominios exigen https. Solo las direcciones locales (localhost, 127.0.0.1, [::1]) admiten http.')
  return { ok: true, origin: url.origin }
}

/** Dónde consulta el CMS un origen ya normalizado. */
function requestTarget(origin: string, env: Record<string, string | undefined>): URL | FrontendCheckFailure {
  const target = new URL(frontendIdentityPath, origin)
  const replacement = env.ILLAPA_LOCAL_FRONTEND_HOST?.trim().toLowerCase()
  if (!replacement || !localHosts.has(target.hostname)) return target
  if (!hostName.test(replacement)) {
    return failure('configuracion', 'ILLAPA_LOCAL_FRONTEND_HOST no es un nombre de host válido. Avise a quien administra la instalación del CMS.')
  }
  target.hostname = replacement
  return target
}

/** Lee como mucho `limit` bytes; `null` si el cuerpo es mayor. */
async function readLimited(response: Response, limit: number): Promise<string | null> {
  const declared = Number(response.headers.get('content-length') ?? '0')
  if (declared > limit || !response.body) {
    await response.body?.cancel().catch(() => {})
    return response.body ? null : ''
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Comprueba que `value` es un origen admitido y que su web declara servir `siteId`;
 * devuelve el origen normalizado y la ruta base que la web declara para ese sitio. */
export async function verifyFrontend(value: unknown, siteId: string, options: Options = {}): Promise<FrontendCheckResult> {
  const normalized = normalizeFrontendOrigin(value)
  if (!normalized.ok) return normalized
  const target = requestTarget(normalized.origin, options.env ?? process.env)
  if (!(target instanceof URL)) return target

  const unreachable = failure('no-responde', 'La web no responde en esa dirección. Compruebe que está en marcha y que la URL es correcta, y vuelva a guardar.')
  const foreign = failure('no-es-illapa', 'La dirección responde, pero no es un frontend de Illapa. Compruebe la URL.')
  const signal = AbortSignal.timeout(options.timeoutMs ?? frontendCheckTimeoutMs)
  let body: string | null
  try {
    const response = await (options.fetch ?? globalThis.fetch)(target, {
      method: 'GET', redirect: 'manual', cache: 'no-store', credentials: 'omit', signal,
      headers: { accept: 'application/json' },
    })
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {})
      return foreign
    }
    body = await readLimited(response, frontendIdentityMaxBytes)
  } catch {
    return unreachable
  }
  if (body === null) return foreign
  let identity: unknown
  try { identity = JSON.parse(body) } catch { return foreign }
  if (!isFrontendIdentityV1(identity)) return foreign
  const declared = identity.sites.find(site => site.siteId === siteId)
  if (!declared) {
    return failure('otro-sitio', `Esa web es un frontend de Illapa, pero no declara servir el sitio «${siteId}».`)
  }
  return { ok: true, origin: normalized.origin, basePath: declared.basePath }
}
