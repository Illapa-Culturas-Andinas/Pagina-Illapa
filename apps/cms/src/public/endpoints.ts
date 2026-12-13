import type { Endpoint, PayloadRequest } from 'payload'
import { publicPaths, type PreviewPage } from '../../../../packages/contracts/content.ts'
import { normalizePath } from '../content/paths.ts'
import { validPreviewToken } from '../content/previewToken.ts'
import * as project from './project.ts'

/**
 * Lectura pública para la web: solo GET, solo contenido publicado y solo los campos del
 * contrato. La vista previa es la única que lee borradores, y exige un enlace firmado.
 */
const json = (body: unknown, status = 200, cache = 'no-store') => Response.json(body, { status, headers: { 'Cache-Control': cache } })
const notFound = () => json({ error: 'not_found' }, 404)
const param = (req: PayloadRequest, name: string) => new URL(req.url ?? '', 'http://cms').searchParams.get(name) ?? ''

async function findSite(req: PayloadRequest, siteId: string) {
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(siteId)) return null
  const { docs } = await req.payload.find({ collection: 'sites', req, overrideAccess: true, depth: 1, limit: 1, where: { siteId: { equals: siteId } } })
  return docs[0] ?? null
}

const siteEndpoint: Endpoint = { path: publicPaths.site.replace('/api', ''), method: 'get', handler: async req => {
  const site = await findSite(req, param(req, 'site'))
  return site ? json(project.site(site)) : notFound()
} }

const pageEndpoint: Endpoint = { path: publicPaths.page.replace('/api', ''), method: 'get', handler: async req => {
  const site = await findSite(req, param(req, 'site'))
  const path = normalizePath(param(req, 'path') || '/')
  if (!site || !path) return notFound()
  const published = { _status: { equals: 'published' } }
  const { docs } = await req.payload.find({ collection: 'pages', req, overrideAccess: true, depth: 2, limit: 1,
    where: { and: [{ site: { equals: site.id } }, { path: { equals: path } }, published] } })
  if (docs[0]) return json(project.page(docs[0]))
  const categories = await req.payload.find({ collection: 'categories', req, overrideAccess: true, depth: 0, limit: 1,
    where: { and: [{ site: { equals: site.id } }, { path: { equals: path } }] } })
  const category = categories.docs[0]
  if (!category) return notFound()
  const children = await req.payload.find({ collection: 'categories', req, overrideAccess: true, depth: 0, limit: 50, where: { parent: { equals: category.id } } })
  const pages = await req.payload.find({ collection: 'pages', req, overrideAccess: true, depth: 1, limit: 48, sort: '-publishedAt',
    where: { and: [{ site: { equals: site.id } }, { category: { in: [category.id, ...children.docs.map(child => child.id)] } }, published] } })
  return json(project.categoryPage(category, pages.docs))
} }

const previewEndpoint: Endpoint = { path: publicPaths.preview.replace('/api', ''), method: 'get', handler: async req => {
  const id = Number(param(req, 'id'))
  if (!Number.isSafeInteger(id) || !validPreviewToken(req.payload.secret, id, param(req, 'token'))) return notFound()
  const doc = await req.payload.findByID({ collection: 'pages', id, req, overrideAccess: true, depth: 2, draft: true, disableErrors: true })
  if (!doc || !doc.site || typeof doc.site !== 'object') return notFound()
  const body: PreviewPage = { siteId: doc.site.siteId, draft: doc._status !== 'published', page: project.page(doc, true) }
  return json(body)
} }

export const publicEndpoints: Endpoint[] = [siteEndpoint, pageEndpoint, previewEndpoint]
