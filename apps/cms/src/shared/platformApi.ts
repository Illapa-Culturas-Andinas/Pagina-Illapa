import { withoutTrailingSlash } from '@platform/kernel/env'
import type { PayloadRequest } from 'payload'
import { isAdmin } from './access.ts'

/**
 * Acceso del CMS a la API de la plataforma (consultas y libro de reclamaciones). Los datos los
 * guarda la API en su propia base; el CMS nunca accede a ella: lee y actúa a través de la API
 * con el token que comparten, y solo para administradores.
 */
const timeoutMs = 6000

/** Dirección y credencial de la API; `null` si no está configurada. */
const api = () => {
  const base = process.env.INQUIRY_API_URL,
    token = process.env.INQUIRY_ADMIN_TOKEN
  return base && token ? { base: withoutTrailingSlash(base), headers: { Authorization: `Bearer ${token}` } } : null
}

export const isAdminRequest = (req: PayloadRequest) => isAdmin(req.user as Parameters<typeof isAdmin>[0])

/** Identificador de un registro de la API, antes de ponerlo en una ruta. */
export const isRecordId = (id: string) => /^[0-9a-f-]{36}$/.test(id)

/** Lista de un recurso de la API: `off` si no está configurada y `error` si no responde. */
export async function loadFromApi<Item>(
  resource: 'inquiries' | 'claims',
  limit: number,
  siteId?: string,
): Promise<Item[] | 'off' | 'error'> {
  const service = api()
  if (!service) return 'off'
  try {
    const response = await fetch(`${service.base}/v1/${resource}?limit=${limit}${siteId ? `&siteId=${siteId}` : ''}`, {
      headers: service.headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    })
    return response.ok ? ((await response.json()) as { items: Item[] }).items : 'error'
  } catch {
    return 'error'
  }
}

/**
 * Reenvía una acción del panel a la API. Devuelve solo el estado: los de `passthrough` tal cual,
 * 404 si la API no está configurada y 502 ante cualquier otro resultado o fallo.
 */
export async function sendToApi(
  path: string,
  init: { method: 'DELETE' | 'PUT'; body?: unknown },
  passthrough: number[],
): Promise<Response> {
  const service = api()
  if (!service) return Response.json({ error: 'not_found' }, { status: 404 })
  try {
    const response = await fetch(`${service.base}${path}`, {
      method: init.method,
      headers: init.body === undefined ? service.headers : { ...service.headers, 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(timeoutMs),
    })
    return new Response(null, { status: passthrough.includes(response.status) ? response.status : 502 })
  } catch {
    return new Response(null, { status: 502 })
  }
}
