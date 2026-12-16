import type { Endpoint } from 'payload'
import type { ClaimRecord } from '../../../../packages/contracts/content.ts'
import { api } from '../inquiries/index.ts'

/**
 * Libro de reclamaciones. Igual que las consultas, las hojas las guarda la API en su propia
 * base de datos; el CMS las lee y registra la respuesta a través de ella, solo para
 * administradores. Una hoja no se borra ni se edita: solo se responde, una vez.
 */
export async function loadClaims(siteId?: string): Promise<ClaimRecord[] | 'off' | 'error'> {
  const service = api()
  if (!service) return 'off'
  try {
    const response = await fetch(`${service.base}/v1/claims?limit=200${siteId ? `&siteId=${siteId}` : ''}`, {
      headers: service.headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    })
    return response.ok ? ((await response.json()) as { items: ClaimRecord[] }).items : 'error'
  } catch {
    return 'error'
  }
}

/** PUT /api/claims/:id/response — solo administradores. */
const answer: Endpoint = {
  path: '/claims/:id/response',
  method: 'put',
  handler: async req => {
    if ((req.user as { role?: string } | null)?.role !== 'admin')
      return Response.json({ error: 'forbidden' }, { status: 403 })
    const service = api(),
      id = String(req.routeParams?.id ?? ''),
      body = (await req.json?.().catch(() => null)) as { text?: unknown } | null,
      text = typeof body?.text === 'string' ? body.text.trim() : ''
    if (!service || !/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: 'not_found' }, { status: 404 })
    if (!text || text.length > 4000) return Response.json({ error: 'invalid' }, { status: 400 })
    try {
      const response = await fetch(`${service.base}/v1/claims/${id}/response`, {
        method: 'PUT',
        headers: { ...service.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(6000),
      })
      return new Response(null, { status: [204, 404, 409].includes(response.status) ? response.status : 502 })
    } catch {
      return new Response(null, { status: 502 })
    }
  },
}

export const claimEndpoints: Endpoint[] = [answer]
