import type { Endpoint, PayloadRequest } from 'payload'
import { publicPaths, type PageNotFound, type PreviewPage, type PublicPaths } from '../../../../packages/contracts/content.ts'
import { normalizePath } from '../content/paths.ts'
import { validPreviewToken } from '../content/previewToken.ts'
import * as project from './project.ts'

/**
 * Lectura pública para la web: solo GET, solo contenido publicado y solo los campos del
 * contrato. La vista previa es la única que lee borradores, y exige un enlace firmado.
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const notFound = (redirect?: string) => json({ error: 'not_found', ...(redirect ? { redirect } : {}) } satisfies PageNotFound, 404)
const param = (req: PayloadRequest, name: string) => new URL(req.url ?? '', 'http://cms').searchParams.get(name) ?? ''
const route = (path: string) => path.replace('/api', '')
const published = { _status: { equals: 'published' } } as const

async function findSite(req: PayloadRequest, siteId: string) {
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(siteId)) return null
  const { docs } = await req.payload.find({ collection: 'sites', req, overrideAccess: true, depth: 1, limit: 1, where: { siteId: { equals: siteId } } })
  return docs[0] ?? null
}

/** La misma página publicada en los otros sitios (comparten `translationKey`). */
async function translations(req: PayloadRequest, page: { translationKey?: string | null; site: unknown }) {
  if (!page.translationKey) return []
  const own = typeof page.site === 'object' && page.site ? (page.site as { id: number }).id : page.site
  const { docs } = await req.payload.find({ collection: 'pages', req, overrideAccess: true, depth: 1, limit: 10, select: { path: true, site: true },
    where: { and: [{ translationKey: { equals: page.translationKey } }, { site: { not_equals: own } }, published] } })
  return docs
}

const siteEndpoint: Endpoint = { path: route(publicPaths.site), method: 'get', handler: async req => {
  const site = await findSite(req, param(req, 'site'))
  if (!site) return notFound()
  const all = await req.payload.find({ collection: 'sites', req, overrideAccess: true, depth: 0, limit: 50, sort: 'siteId', select: { siteId: true, locale: true, name: true, url: true } })
  return json(project.site(site, all.docs))
} }

const pageEndpoint: Endpoint = { path: route(publicPaths.page), method: 'get', handler: async req => {
  const site = await findSite(req, param(req, 'site'))
  const path = normalizePath(param(req, 'path') || '/')
  if (!site || !path) return notFound()
  const inSite = { site: { equals: site.id } }
  const { docs } = await req.payload.find({ collection: 'pages', req, overrideAccess: true, depth: 2, limit: 1, where: { and: [inSite, { path: { equals: path } }, published] } })
  if (docs[0]) return json(project.page(docs[0], site, await translations(req, docs[0])))

  const categories = await req.payload.find({ collection: 'categories', req, overrideAccess: true, depth: 1, limit: 1, where: { and: [inSite, { path: { equals: path } }] } })
  const category = categories.docs[0]
  if (category) {
    const children = await req.payload.find({ collection: 'categories', req, overrideAccess: true, depth: 0, limit: 50, where: { parent: { equals: category.id } } })
    const pages = await req.payload.find({ collection: 'pages', req, overrideAccess: true, depth: 1, limit: 48, sort: '-publishedAt',
      where: { and: [inSite, { category: { in: [category.id, ...children.docs.map(child => child.id)] } }, published] } })
    return json(project.categoryPage(category, pages.docs, site))
  }

  // La ruta ya no existe: si la página se movió, se indica su ruta nueva.
  const moved = await req.payload.find({ collection: 'redirects', req, overrideAccess: true, depth: 0, limit: 1, where: { and: [inSite, { from: { equals: path } }] } })
  return notFound(moved.docs[0]?.to)
} }

const previewEndpoint: Endpoint = { path: route(publicPaths.preview), method: 'get', handler: async req => {
  const id = Number(param(req, 'id'))
  if (!Number.isSafeInteger(id) || !validPreviewToken(req.payload.secret, id, param(req, 'token'))) return notFound()
  const doc = await req.payload.findByID({ collection: 'pages', id, req, overrideAccess: true, depth: 2, draft: true, disableErrors: true })
  if (!doc || !doc.site || typeof doc.site !== 'object') return notFound()
  // Vista previa de una plantilla aún sin guardar: el panel indica el orden que se está probando.
  const order = param(req, 'order').split(',').filter(slot => /^[a-f0-9]{8,40}$/.test(slot))
  if (order.length) doc.components = order.flatMap(slot => (doc.components ?? []).find(block => block.slotId === slot) ?? [])
  const body: PreviewPage = { siteId: doc.site.siteId, draft: doc._status !== 'published', page: project.page(doc, doc.site, [], true) }
  return json(body)
} }

const pathsEndpoint: Endpoint = { path: route(publicPaths.paths), method: 'get', handler: async req => {
  const site = await findSite(req, param(req, 'site'))
  if (!site) return notFound()
  const inSite = { site: { equals: site.id } }
  const [pages, categories] = await Promise.all([
    req.payload.find({ collection: 'pages', req, overrideAccess: true, depth: 0, limit: 2000, select: { path: true, updatedAt: true, seo: true }, where: { and: [inSite, published] } }),
    req.payload.find({ collection: 'categories', req, overrideAccess: true, depth: 0, limit: 500, select: { path: true, updatedAt: true }, where: inSite }),
  ])
  const paths = new Map<string, string>()
  for (const category of categories.docs) if (category.path) paths.set(category.path, category.updatedAt)
  for (const page of pages.docs) if (page.path && !page.seo?.noindex) paths.set(page.path, page.updatedAt)
  const body: PublicPaths = { siteId: site.siteId, url: site.url, locale: site.locale, paths: [...paths].map(([path, updatedAt]) => ({ path, updatedAt })) }
  return json(body)
} }

export const publicEndpoints: Endpoint[] = [siteEndpoint, pageEndpoint, previewEndpoint, pathsEndpoint]
