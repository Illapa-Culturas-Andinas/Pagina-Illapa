import type { Endpoint } from 'payload'
import { isAdminRequest, isRecordId, loadFromApi, sendToApi } from '../shared/platformApi.ts'

/** Consultas recibidas por el formulario de la web. Las guarda la API; el CMS las lee y las borra a través de ella. */
export type InquiryItem = {
  id: string
  siteId: string
  name: string
  email: string
  message: string
  createdAt: string
}

export const loadInquiries = (siteId?: string) => loadFromApi<InquiryItem>('inquiries', 100, siteId)

/** DELETE /api/inquiries/:id — solo administradores. */
const remove: Endpoint = {
  path: '/inquiries/:id',
  method: 'delete',
  handler: async req => {
    if (!isAdminRequest(req)) return Response.json({ error: 'forbidden' }, { status: 403 })
    const id = String(req.routeParams?.id ?? '')
    if (!isRecordId(id)) return Response.json({ error: 'not_found' }, { status: 404 })
    return sendToApi(`/v1/inquiries/${id}`, { method: 'DELETE' }, [204, 404])
  },
}

export const inquiryEndpoints: Endpoint[] = [remove]
