import type { Endpoint } from 'payload'
import type { ClaimRecord } from '@platform/contracts/content'
import { isAdminRequest, isRecordId, loadFromApi, sendToApi } from '../shared/platformApi.ts'

/**
 * Libro de reclamaciones. Igual que las consultas, las hojas las guarda la API; el CMS las lee
 * y registra la respuesta a través de ella. Una hoja no se borra ni se edita: solo se responde, una vez.
 */
export const loadClaims = (siteId?: string) => loadFromApi<ClaimRecord>('claims', 200, siteId)

/** PUT /api/claims/:id/response — solo administradores. */
const answer: Endpoint = {
  path: '/claims/:id/response',
  method: 'put',
  handler: async req => {
    if (!isAdminRequest(req)) return Response.json({ error: 'forbidden' }, { status: 403 })
    const id = String(req.routeParams?.id ?? ''),
      body = (await req.json?.().catch(() => null)) as { text?: unknown } | null,
      text = typeof body?.text === 'string' ? body.text.trim() : ''
    if (!isRecordId(id)) return Response.json({ error: 'not_found' }, { status: 404 })
    if (!text || text.length > 4000) return Response.json({ error: 'invalid' }, { status: 400 })
    return sendToApi(`/v1/claims/${id}/response`, { method: 'PUT', body: { text } }, [204, 404, 409])
  },
}

export const claimEndpoints: Endpoint[] = [answer]
