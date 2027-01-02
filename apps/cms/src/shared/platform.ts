import { platformApi, type PlatformApi, type SeoGrant } from '@platform/contracts/client'
import { withoutTrailingSlash } from '@platform/kernel/env'
import { apiAudience, apiTokenSeconds, signToken } from '@platform/kernel/token'
import type { Endpoint } from 'payload'
import { delegationToken } from '../assistant/delegation.ts'
import { apiAccess } from './access.ts'
import { json } from './http.ts'
import { seoGrant, seoSite } from './seo.ts'

/**
 * Relación del CMS con la API de la plataforma (consultas, libro de reclamaciones). Los datos
 * son de la API y el CMS no los reenvía: solo dice quién usa el panel, con un token de minutos
 * firmado para esa persona, y el panel habla con la API con el cliente de `@platform/contracts`.
 */
type PanelUser = { id: number | string; role?: string | null; name?: string | null }

/** Lo que un token permite además de identificar a la persona. */
type Extra = {
  /** El permiso que la API pasa al asistente para que actúe en el CMS en nombre de esa persona. */
  cms?: string
  /** El sitio cuyos resultados puede leer. */
  seo?: SeoGrant
}

/** Token de la API para quien usa el panel; `null` si falta el secreto compartido. */
export function platformToken(user: PanelUser, extra: Extra = {}): string | null {
  const secret = process.env.PLATFORM_TOKEN_SECRET ?? ''
  if (secret.length < 32) return null
  // Para la API solo hay administradores y el resto: un jefe de área no ve consultas ni reclamaciones.
  const role = user.role === 'admin' ? 'admin' : 'editor'
  const claims = {
    aud: apiAudience,
    sub: String(user.id),
    role,
    // Un programador gestiona sus propias claves de la API, con su nombre a la vista del administrador.
    ...(apiAccess(user) === 'own' ? { api: 'own', name: user.name ?? '' } : {}),
    ...extra,
  }
  return signToken(claims, secret, apiTokenSeconds)
}

/** Dirección de la API para el navegador del panel; `null` si no está configurada. */
export const apiPublicUrl = () => withoutTrailingSlash(process.env.API_PUBLIC_URL ?? '') || null

/** La API vista desde el servidor del CMS, en nombre de quien abre la vista; `null` si no está configurada. */
export function panelApi(user: PanelUser, extra?: Extra): PlatformApi | null {
  const base = withoutTrailingSlash(process.env.PLATFORM_API_URL ?? '')
  const token = platformToken(user, extra)
  return base && token ? platformApi(base, { token: () => token }) : null
}

/** Lista para una vista del panel: `off` si la API no está configurada y `error` si no responde. */
export async function listFromApi<Item>(
  api: PlatformApi | null,
  read: (api: PlatformApi, signal: AbortSignal) => Promise<{ data?: { items: Item[] } }>,
): Promise<Item[] | 'off' | 'error'> {
  if (!api) return 'off'
  try {
    return (await read(api, AbortSignal.timeout(6000))).data?.items ?? 'error'
  } catch {
    return 'error'
  }
}

/**
 * GET /api/platform/token — el token de la API de quien tiene la sesión abierta.
 * Con `?scope=assistant` incluye el permiso del asistente para esa sesión; con `?scope=seo`, el de
 * leer los resultados del sitio activo.
 */
const token: Endpoint = {
  path: '/platform/token',
  method: 'get',
  handler: async req => {
    if (!req.user) return json({ error: 'unauthorized' }, 401)
    const scope = req.searchParams.get('scope')
    const forAssistant = scope === 'assistant'
    const cms = forAssistant ? delegationToken(req) : null
    if (forAssistant && !cms) return json({ error: 'unauthorized' }, 401)
    const site = scope === 'seo' ? await seoSite(req) : null
    if (scope === 'seo' && !site) return json({ error: 'unauthorized' }, 401)
    const value = platformToken(req.user, { ...(cms && { cms }), ...(site && { seo: seoGrant(site) }) })
    return value ? json({ token: value, expiresIn: apiTokenSeconds }) : json({ error: 'platform_off' }, 503)
  },
}

export const platformEndpoints: Endpoint[] = [token]
