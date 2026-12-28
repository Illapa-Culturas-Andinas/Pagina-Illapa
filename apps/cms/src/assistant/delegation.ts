import { signToken, verifyToken } from '@platform/kernel/token'
import type { AuthStrategy, PayloadRequest } from 'payload'

/**
 * Permiso con el que el asistente de contenidos actúa en el CMS en nombre de quien lo usa.
 * No es su sesión: dura diez minutos, solo abre las rutas que el asistente necesita (quién soy,
 * buscar y leer páginas, crear y guardar borradores, copiar una página a otro sitio, y la
 * descripción de las páginas y de dónde se pueden crear) y deja de valer en cuanto esa persona
 * cierra sesión. Lo firma el CMS con un secreto que solo él tiene.
 */
export const assistantStrategyName = 'assistant'
const audience = 'cms-assistant'
const seconds = 600

type Session = { id: string; expiresAt?: string | Date | null }

/** El permiso para la sesión con la que llega la petición; `null` si no llega con una sesión. */
export function delegationToken(req: PayloadRequest): string | null {
  const user = req.user as { id: number | string; _sid?: string } | null
  if (!user?._sid || actsAsAssistant(req)) return null
  return signToken({ aud: audience, sub: String(user.id), sid: user._sid }, req.payload.secret, seconds)
}

/** `true` si la petición llega con el permiso del asistente y no con la sesión de una persona. */
export const actsAsAssistant = (req: PayloadRequest) =>
  (req.user as { _strategy?: string } | null)?._strategy === assistantStrategyName

const page = /^\/pages\/\d+$/
const pageCopy = /^\/pages\/\d+\/copy$/

/** Lo único que el permiso deja hacer. `path` va sin el prefijo de la API; `draft` es `?draft=true`. */
export function delegationAllows(method: string, path: string, draft: boolean): boolean {
  if (method === 'GET')
    return ['/users/me', '/pages', '/assistant/schema', '/assistant/options'].includes(path) || page.test(path)
  // La copia nace siempre como borrador; lo demás lo decide `?draft=true`.
  if (method === 'POST') return pageCopy.test(path) || (path === '/pages' && draft)
  return method === 'PATCH' && page.test(path) && draft
}

/**
 * Identifica a quien presenta un permiso válido en una ruta permitida. En cualquier otro caso
 * no identifica a nadie y la petición sigue como anónima.
 */
export const assistantStrategy: AuthStrategy = {
  name: assistantStrategyName,
  authenticate: async ({ headers, payload, req }) => {
    const token = /^(?:JWT|Bearer) (\S+)$/.exec(headers.get('Authorization') ?? '')?.[1]
    const claims = token ? verifyToken(token, payload.secret, audience) : null
    const api = payload.config.routes.api
    if (!claims || !req?.pathname?.startsWith(`${api}/`) || !/^\d+$/.test(claims.sub)) return { user: null }
    const draft = req.searchParams?.get('draft') === 'true'
    if (!delegationAllows(req.method ?? '', req.pathname.slice(api.length), draft)) return { user: null }
    const user = await payload.findByID({
      collection: 'users',
      id: Number(claims.sub),
      depth: 0,
      overrideAccess: true,
      disableErrors: true,
      req,
    })
    // La sesión desde la que se pidió el permiso debe seguir abierta.
    const session = ((user?.sessions ?? []) as Session[]).find(({ id }) => id === claims.sid)
    if (!user || !session || (session.expiresAt && new Date(session.expiresAt) <= new Date())) return { user: null }
    return { user: { ...user, collection: 'users', _strategy: assistantStrategyName } }
  },
}
