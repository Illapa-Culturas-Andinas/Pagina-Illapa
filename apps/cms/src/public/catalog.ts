import type { PayloadRequest, Where } from 'payload'
import {
  publicPaths,
  type PageList,
  type PageSummary,
  type PublicCategories,
  type PublicDocument,
} from '@platform/contracts/content'
import { card } from '../catalog/shared/card.ts'
import { image, str } from '../catalog/shared/values.ts'
import type { Category, Page, Site } from '../payload-types.ts'
import { json } from '../shared/http.ts'
import { join, page as projectPage } from './page.ts'
import { notFound, param, publicGet, published, system, translations } from './reading.ts'
import { resolveAutoCards } from './related.ts'

/**
 * El contenido publicado como catálogo: listas con filtros y páginas por identificador. Lo lee la API de la
 * plataforma para entregarlo a otras empresas. Lo que se oculta a los buscadores tampoco sale aquí.
 */
const listed: Where = { and: [published, { 'seo.noindex': { not_equals: true } }] }
const largest = 100

/** Un entero positivo de la consulta; `null` si falta y `NaN` si está mal escrito. */
const whole = (req: PayloadRequest, name: string) => {
  const value = param(req, name)
  return value === '' ? null : /^\d{1,9}$/.test(value) ? Number(value) : NaN
}

async function sitesOf(req: PayloadRequest): Promise<Site[]> {
  const asked = param(req, 'sites').split(',').filter(Boolean)
  if (!asked.length) return []
  const where = { siteId: { in: asked } }
  return (await req.payload.find({ collection: 'sites', req, ...system, depth: 0, limit: 50, where })).docs
}

const section = (category: unknown) => {
  const { title, path } = (category && typeof category === 'object' ? category : {}) as Partial<Category>
  return title && path ? { title, path } : undefined
}

function summary(doc: Page, site: Site): PageSummary {
  const template = doc.template && typeof doc.template === 'object' ? doc.template : null
  const shown = card(doc, { locale: site.locale })
  return {
    ...shown,
    id: doc.id,
    siteId: site.siteId,
    url: join(site.url, shown.path),
    template: str(template?.key) ?? null,
    category: section(doc.category),
    topics: (doc.topics ?? []).flatMap(topic => section(topic) ?? []),
    updatedAt: str(doc.updatedAt),
  }
}

/** Páginas publicadas que cumplen los filtros, en orden de identificador: así una edición no mueve la lista. */
const pagesEndpoint = publicGet(publicPaths.pages, async req => {
  const [after, category, limit, minDays, maxDays, maxPrice] = [
    'after',
    'category',
    'limit',
    'minDays',
    'maxDays',
    'maxPrice',
  ].map(name => whole(req, name))
  const since = param(req, 'updatedAfter')
  if ([after, category, limit, minDays, maxDays, maxPrice].some(Number.isNaN) || (since && !Date.parse(since)))
    return json({ error: 'invalid_request' }, 400)
  const sites = await sitesOf(req)
  const template = param(req, 'template')
  const words = param(req, 'search').slice(0, 100).split(/\s+/).filter(Boolean).slice(0, 6)
  const size = Math.min(largest, Math.max(1, limit ?? 20))
  const scope = category
    ? await req.payload.find({
        collection: 'categories',
        req,
        ...system,
        depth: 0,
        limit: 200,
        select: {},
        where: { or: [{ id: { equals: category } }, { parent: { equals: category } }] },
      })
    : null
  const inScope = scope?.docs.map(({ id }) => id) ?? []
  const filters: Where[] = [listed, { site: { in: sites.map(({ id }) => id) } }]
  if (after) filters.push({ id: { greater_than: after } })
  if (template) filters.push({ 'template.key': { equals: template } })
  if (scope) filters.push({ or: [{ category: { in: inScope } }, { topics: { in: inScope } }] })
  for (const word of words) filters.push({ or: [{ title: { like: word } }, { excerpt: { like: word } }] })
  if (since) filters.push({ updatedAt: { greater_than: new Date(since).toISOString() } })
  const facts: Where[] = []
  if (minDays !== null) facts.push({ 'components.days': { greater_than_equal: minDays } })
  if (maxDays !== null) facts.push({ 'components.days': { less_than_equal: maxDays } })
  if (maxPrice !== null) facts.push({ 'components.priceFrom': { less_than_equal: maxPrice } })
  // Payload no admite dos condiciones sobre el mismo componente en una consulta: cada una va en la suya.
  for (const fact of sites.length ? facts : []) {
    const matching = await req.payload.find({
      collection: 'pages',
      req,
      ...system,
      depth: 0,
      pagination: false,
      select: {},
      where: { and: [...filters, fact] },
    })
    filters.push({ id: { in: matching.docs.map(({ id }) => id) } })
  }
  const { docs } = sites.length
    ? await req.payload.find({
        collection: 'pages',
        req,
        ...system,
        depth: 1,
        // Uno de más: así se sabe si quedan otras sin contarlas.
        limit: size + 1,
        pagination: false,
        sort: 'id',
        where: { and: filters },
      })
    : { docs: [] }
  const items = docs.slice(0, size).flatMap(doc => {
    const site = sites.find(({ id }) => id === (typeof doc.site === 'object' ? doc.site?.id : doc.site))
    return site ? [summary(doc, site)] : []
  })
  return json({ items, next: items.at(-1)?.id ?? after, more: docs.length > size } satisfies PageList)
})

/** Una página publicada por su identificador. */
const documentEndpoint = publicGet(publicPaths.document, async req => {
  const { docs } = await req.payload.find({
    collection: 'pages',
    req,
    ...system,
    depth: 2,
    limit: 1,
    where: { and: [listed, { id: { equals: whole(req, 'id') || 0 } }] },
  })
  const doc = docs[0]
  if (!doc?.site || typeof doc.site !== 'object') return notFound()
  await resolveAutoCards(req, doc)
  return json({
    siteId: doc.site.siteId,
    page: projectPage(doc, doc.site, await translations(req, doc)),
  } satisfies PublicDocument)
})

const categoriesEndpoint = publicGet(publicPaths.categories, async req => {
  const sites = await sitesOf(req)
  const items: PublicCategories['items'] = []
  for (const site of sites) {
    const { docs } = await req.payload.find({
      collection: 'categories',
      req,
      ...system,
      depth: 1,
      limit: 500,
      sort: 'path',
      where: { site: { equals: site.id } },
    })
    for (const { id, title, path, parent, description, image: cover } of docs)
      if (path)
        items.push({
          id,
          siteId: site.siteId,
          title,
          path,
          url: join(site.url, path),
          parentId: (typeof parent === 'object' ? parent?.id : parent) ?? null,
          description: str(description),
          image: image(cover, { locale: site.locale }, 'full'),
        })
  }
  return json({ items } satisfies PublicCategories)
})

export const catalogEndpoints = [pagesEndpoint, documentEndpoint, categoriesEndpoint]
