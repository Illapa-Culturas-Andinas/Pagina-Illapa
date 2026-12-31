import type { Endpoint, PayloadHandler, PayloadRequest } from 'payload'
import type { PageNotFound } from '@platform/contracts/content'
import { idOf } from '../shared/access.ts'
import { json } from '../shared/http.ts'
import { clientKey, isPlatformReader, withinLimit } from '../shared/rateLimit.ts'
import type { Page } from '../payload-types.ts'

/** Lo que comparten los endpoints de lectura pública. */
export const notFound = (redirect?: string) =>
  json({ error: 'not_found', ...(redirect ? { redirect } : {}) } satisfies PageNotFound, 404)
export const param = (req: PayloadRequest, name: string) =>
  new URL(req.url ?? '', 'http://cms').searchParams.get(name) ?? ''
export const published = { _status: { equals: 'published' } } as const
/** Trabajo del sistema: estas lecturas ya filtran por publicado y proyectan solo el contrato. */
export const system = { overrideAccess: true } as const

/** Declara un endpoint público con su límite de peticiones por origen. */
export function publicGet(path: string, handler: PayloadHandler): Endpoint {
  return {
    path: path.replace('/api', ''),
    method: 'get',
    handler: req => {
      if (!isPlatformReader(req.headers) && !withinLimit(clientKey(req.headers))) {
        return Response.json({ error: 'too_many_requests' }, { status: 429, headers: { 'Retry-After': '60' } })
      }
      return handler(req)
    },
  }
}

/**
 * La misma página publicada en los otros sitios (comparten `translationKey`). Solo entre páginas abiertas a los
 * buscadores: una oculta no puede ser la versión en otro idioma de ninguna.
 */
export async function translations(req: PayloadRequest, page: Pick<Page, 'translationKey' | 'site' | 'seo'>) {
  if (!page.translationKey || page.seo?.noindex) return []
  const { docs } = await req.payload.find({
    collection: 'pages',
    req,
    ...system,
    depth: 1,
    limit: 10,
    select: { path: true, site: true },
    where: {
      and: [
        { translationKey: { equals: page.translationKey } },
        { site: { not_equals: idOf(page.site) } },
        { 'seo.noindex': { not_equals: true } },
        published,
      ],
    },
  })
  return docs
}
