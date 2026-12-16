import type { Endpoint } from 'payload'

/**
 * Consultas recibidas por el formulario de la web. Las guarda la API en su propia base de
 * datos; el CMS nunca accede a ella: las lee y las borra a través de la API, con el token
 * que comparten, y solo para administradores.
 */
export type InquiryItem = {
  id: string
  siteId: string
  name: string
  email: string
  message: string
  createdAt: string
}

/** Acceso a la API con el token que comparten; `null` si no está configurada. */
export const api = () => {
  const base = process.env.INQUIRY_API_URL,
    token = process.env.INQUIRY_ADMIN_TOKEN
  return base && token ? { base: base.replace(/\/+$/, ''), headers: { Authorization: `Bearer ${token}` } } : null
}

export async function loadInquiries(siteId?: string): Promise<InquiryItem[] | 'off' | 'error'> {
  const service = api()
  if (!service) return 'off'
  try {
    const response = await fetch(`${service.base}/v1/inquiries?limit=100${siteId ? `&siteId=${siteId}` : ''}`, {
      headers: service.headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    })
    return response.ok ? ((await response.json()) as { items: InquiryItem[] }).items : 'error'
  } catch {
    return 'error'
  }
}

/** DELETE /api/inquiries/:id — solo administradores. */
const remove: Endpoint = {
  path: '/inquiries/:id',
  method: 'delete',
  handler: async req => {
    if ((req.user as { role?: string } | null)?.role !== 'admin')
      return Response.json({ error: 'forbidden' }, { status: 403 })
    const service = api(),
      id = String(req.routeParams?.id ?? '')
    if (!service || !/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: 'not_found' }, { status: 404 })
    try {
      const response = await fetch(`${service.base}/v1/inquiries/${id}`, {
        method: 'DELETE',
        headers: service.headers,
        signal: AbortSignal.timeout(6000),
      })
      return new Response(null, { status: response.status === 204 ? 204 : response.status === 404 ? 404 : 502 })
    } catch {
      return new Response(null, { status: 502 })
    }
  },
}

export const inquiryEndpoints: Endpoint[] = [remove]
