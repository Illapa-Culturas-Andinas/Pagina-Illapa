import type { Endpoint, PayloadRequest } from 'payload'
import { publicPaths, type PreviewPage, type PublicPaths } from '@platform/contracts/content'
import { recordMissing } from '../collections/missing-paths/record.ts'
import { validPreviewToken } from '../collections/pages/previewToken.ts'
import { normalizePath, pageNumber, redirectSource } from '../shared/paths.ts'
import { json } from '../shared/http.ts'
import { isPlatformReader } from '../shared/rateLimit.ts'
import { catalogEndpoints } from './catalog.ts'
import { categoryPage, page as projectPage } from './page.ts'
import { notFound, param, publicGet, published, system, translations } from './reading.ts'
import { resolveAutoCards } from './related.ts'
import { site as projectSite } from './site.ts'

/** Tarjetas por página en el listado de una categoría. */
const listingSize = 24

/**
 * Lectura pública para la web: solo GET, solo contenido publicado y solo los campos del
 * contrato. La vista previa es la única que lee borradores, y exige un enlace firmado.
 */
async function findSite(req: PayloadRequest, siteId: string) {
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(siteId)) return null
  const { docs } = await req.payload.find({
    collection: 'sites',
    req,
    ...system,
    depth: 1,
    limit: 1,
    where: { siteId: { equals: siteId } },
  })
  return docs[0] ?? null
}

/** Destino de la redirección guardada para una ruta, si la hay. */
async function movedTo(req: PayloadRequest, site: number, from: string | null): Promise<string | undefined> {
  if (!from) return undefined
  const moved = await req.payload.find({
    collection: 'redirects',
    req,
    ...system,
    depth: 0,
    limit: 1,
    where: { and: [{ site: { equals: site } }, { from: { equals: from } }] },
  })
  return moved.docs[0]?.to
}

/** Responde que una ruta no existe y a dónde se movió; si a ninguna parte, queda anotada para el panel. */
async function missing(req: PayloadRequest, site: number, from: string | null) {
  const to = await movedTo(req, site, from)
  // Solo lo que pide la web: desde fuera, cualquiera llenaría la lista.
  if (!to && isPlatformReader(req.headers)) void recordMissing(req.payload, site, from)
  return notFound(to)
}

const siteEndpoint = publicGet(publicPaths.site, async req => {
  const site = await findSite(req, param(req, 'site'))
  if (!site) return notFound()
  const all = await req.payload.find({
    collection: 'sites',
    req,
    ...system,
    depth: 0,
    limit: 50,
    sort: 'siteId',
    select: { siteId: true, locale: true, name: true, url: true },
  })
  return json(projectSite(site, all.docs))
})

const pageEndpoint = publicGet(publicPaths.page, async req => {
  const site = await findSite(req, param(req, 'site'))
  if (!site) return notFound()
  const inSite = { site: { equals: site.id } }
  const requested = param(req, 'path') || '/'
  const path = normalizePath(requested)
  // Una dirección que este sitio nunca tuvo (mayúsculas, `.pdf`…) solo puede ser una redirección heredada.
  if (!path) return missing(req, site.id, redirectSource(requested))
  const atPath = { path: { equals: path } }

  const pages = await req.payload.find({
    collection: 'pages',
    req,
    ...system,
    depth: 2,
    limit: 1,
    where: { and: [inSite, atPath, published] },
  })
  const page = pages.docs[0]
  if (page) {
    await resolveAutoCards(req, page)
    return json(projectPage(page, site, await translations(req, page)))
  }

  const categories = await req.payload.find({
    collection: 'categories',
    req,
    ...system,
    depth: 1,
    limit: 1,
    where: { and: [inSite, atPath] },
  })
  const category = categories.docs[0]
  if (category) {
    const children = await req.payload.find({
      collection: 'categories',
      req,
      ...system,
      depth: 0,
      limit: 50,
      where: { parent: { equals: category.id } },
    })
    const number = pageNumber(param(req, 'page'))
    const listed = await req.payload.find({
      collection: 'pages',
      req,
      ...system,
      depth: 1,
      limit: listingSize,
      page: number,
      sort: ['-publishedAt', 'title'],
      // Las páginas de la categoría y de sus subcategorías, y las que la llevan como tema.
      where: {
        and: [
          inSite,
          {
            or: [
              { category: { in: [category.id, ...children.docs.map(child => child.id)] } },
              { topics: { in: [category.id] } },
            ],
          },
          published,
        ],
      },
    })
    if (number > Math.max(1, listed.totalPages)) return notFound()
    return json(categoryPage(category, listed.docs, site, { page: number, totalPages: listed.totalPages }))
  }

  // La ruta ya no existe: si la página se movió, se indica su ruta nueva.
  return missing(req, site.id, path)
})

const previewEndpoint = publicGet(publicPaths.preview, async req => {
  const id = Number(param(req, 'id'))
  if (!Number.isSafeInteger(id) || !validPreviewToken(req.payload.secret, id, param(req, 'token'))) return notFound()
  const doc = await req.payload.findByID({
    collection: 'pages',
    id,
    req,
    ...system,
    depth: 2,
    draft: true,
    disableErrors: true,
  })
  if (!doc || !doc.site || typeof doc.site !== 'object') return notFound()
  // Vista previa de una plantilla aún sin guardar: el panel indica el orden que se está probando.
  const order = param(req, 'order')
    .split(',')
    .filter(slot => /^[a-f0-9]{8,40}$/.test(slot))
  await resolveAutoCards(req, doc, true)
  if (order.length) {
    doc.components = order.flatMap(slot => (doc.components ?? []).find(block => block.slotId === slot) ?? [])
  }
  const body: PreviewPage = {
    siteId: doc.site.siteId,
    draft: doc._status !== 'published',
    page: projectPage(doc, doc.site, [], true),
  }
  return json(body)
})

const pathsEndpoint = publicGet(publicPaths.paths, async req => {
  const site = await findSite(req, param(req, 'site'))
  if (!site) return notFound()
  const inSite = { site: { equals: site.id } }
  const [pages, categories] = await Promise.all([
    req.payload.find({
      collection: 'pages',
      req,
      ...system,
      depth: 0,
      limit: 2000,
      select: { path: true, updatedAt: true, seo: true },
      where: { and: [inSite, published] },
    }),
    req.payload.find({
      collection: 'categories',
      req,
      ...system,
      depth: 0,
      limit: 500,
      select: { path: true, updatedAt: true },
      where: inSite,
    }),
  ])
  const paths = new Map<string, string>()
  for (const category of categories.docs) if (category.path) paths.set(category.path, category.updatedAt)
  for (const page of pages.docs) if (page.path && !page.seo?.noindex) paths.set(page.path, page.updatedAt)
  const body: PublicPaths = {
    siteId: site.siteId,
    url: site.url,
    locale: site.locale,
    paths: [...paths].map(([path, updatedAt]) => ({ path, updatedAt })),
  }
  return json(body)
})

export const publicEndpoints: Endpoint[] = [
  siteEndpoint,
  pageEndpoint,
  previewEndpoint,
  pathsEndpoint,
  ...catalogEndpoints,
]
