import type { PayloadRequest } from 'payload'
import { idOf } from '../../shared/access.ts'
import { previewToken } from './previewToken.ts'

/** Dirección de la vista previa en la web del sitio. La web renderiza; el CMS solo la enmarca. */
export async function previewUrl(data: { id?: unknown; site?: unknown }, req: PayloadRequest): Promise<string | null> {
  const site = idOf(data.site)
  if (!data.id || !site) return null
  const { url, siteId } = await req.payload.findByID({
    collection: 'sites',
    id: site,
    req,
    overrideAccess: true,
    depth: 0,
    select: { url: true, siteId: true },
  })
  const target = new URL(`${url.replace(/\/+$/, '')}/preview/${siteId}/`)
  target.searchParams.set('id', String(data.id))
  target.searchParams.set('token', previewToken(req.payload.secret, Number(data.id)))
  return target.toString()
}
