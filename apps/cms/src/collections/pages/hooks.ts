import {
  APIError,
  ValidationError,
  type CollectionBeforeValidateHook,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
} from 'payload'
import { idOf, managesPeople } from '../../shared/access.ts'
import { actsAsAssistant } from '../../assistant/delegation.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'
import { pagePath, reservedSegments, slugFrom } from '../../shared/paths.ts'
import { contentChanged } from '../../shared/platformEvents.ts'
import { composed } from './compose.ts'

const system = { skipActivity: true } // trabajo del sistema: no es una acción de la persona

/** Política de publicación del sitio: si exige aprobación, publica un administrador o un jefe de área. */
export const requireApproval: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  if (data._status !== 'published') return data
  // El asistente nunca publica, tampoco en nombre de un administrador.
  if (actsAsAssistant(req)) throw new APIError(say(req, errors.assistantDraftsOnly), 403)
  if (managesPeople(req.user)) return { ...data, reviewRequested: false } // publicada: ya no está pendiente
  if (!req.user) return data // trabajo del sistema (siembra, publicación programada)
  const site = idOf(data.site ?? originalDoc?.site)
  const policy = site
    ? await req.payload.findByID({
        collection: 'sites',
        id: site,
        req,
        overrideAccess: true,
        depth: 0,
        select: { requireReview: true },
      })
    : null
  if (policy?.requireReview) throw new APIError(say(req, errors.needsApproval), 403)
  return data
}

/** Al publicar una página, se avisa a los buscadores de su dirección (IndexNow). */
export const announce: CollectionAfterChangeHook = async ({ doc, req }) => {
  if (doc._status !== 'published' || !doc.path || req.query?.autosave) return doc
  const site = idOf(doc.site)
  if (!site) return doc
  const { url } = await req.payload.findByID({
    collection: 'sites',
    id: site,
    req,
    overrideAccess: true,
    depth: 0,
    select: { url: true },
  })
  contentChanged({ siteUrl: url, url: url.replace(/\/+$/, '') + doc.path })
  return doc
}

/** Al publicar una página cuya ruta cambió, la ruta antigua pasa a redirigir a la nueva. */
export const redirectOldPath: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  const from = previousDoc?.path,
    to = doc.path,
    site = idOf(doc.site)
  if (doc._status !== 'published' || previousDoc?._status !== 'published' || !from || !to || from === to || !site)
    return doc
  const inSite = { site: { equals: site } }
  // La ruta nueva deja de ser origen de redirección (evita bucles) y la antigua apunta a la nueva.
  await req.payload.delete({
    collection: 'redirects',
    req,
    overrideAccess: true,
    context: system,
    where: { and: [inSite, { from: { in: [from, to] } }] },
  })
  await req.payload.update({
    collection: 'redirects',
    req,
    overrideAccess: true,
    context: system,
    where: { and: [inSite, { to: { equals: from } }] },
    data: { to },
  })
  await req.payload.create({
    collection: 'redirects',
    req,
    overrideAccess: true,
    context: system,
    data: { site, from, to },
  })
  return doc
}

/** El autoguardado crea un borrador al abrir «Crear». Los que se abandonaron sin título se retiran al crear el siguiente. */
export const pruneEmptyDrafts: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
  if (operation !== 'create') return doc
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  await req.payload.delete({
    collection: 'pages',
    req,
    overrideAccess: true,
    context: system,
    where: {
      and: [
        { id: { not_equals: doc.id } },
        { _status: { equals: 'draft' } },
        { title: { exists: false } },
        { publishedAt: { exists: false } },
        { createdAt: { less_than: hourAgo } },
      ],
    },
  })
  return doc
}

/** La ruta pública se deriva siempre aquí (categoría + slug) y no puede repetirse dentro de un sitio. */
export const derivePath: CollectionBeforeValidateHook = async ({ data, originalDoc, req }) => {
  if (!data) return data
  const merged = { ...originalDoc, ...data }
  data.slug = slugFrom(data.slug || merged.slug, merged.title)
  const isIndex = Boolean(merged.categoryIndex) && !merged.home
  if (isIndex && !idOf(merged.category)) {
    throw new ValidationError({
      req,
      errors: [{ path: 'categoryIndex', message: say(req, errors.indexNeedsCategory) }],
    })
  }
  if (!merged.home && !isIndex && !data.slug) return data // borrador aún sin título
  const categoryId = idOf(merged.category)
  const category = categoryId
    ? await req.payload.findByID({
        collection: 'categories',
        id: categoryId,
        req,
        overrideAccess: true,
        depth: 0,
        disableErrors: true,
      })
    : null
  if (!merged.home && !isIndex && !category && reservedSegments.includes(data.slug))
    throw new ValidationError({ req, errors: [{ path: 'slug', message: say(req, errors.reservedSlug) }] })
  // La portada de una categoría ocupa la ruta de la propia categoría (/destinos/cusco/).
  data.path =
    isIndex && category?.path ? category.path : pagePath({ home: merged.home, slug: data.slug }, category?.path ?? null)
  // Una ruta, una página: en cada sitio no puede repetirse.
  const { docs } = await req.payload.find({
    collection: 'pages',
    req,
    overrideAccess: true,
    depth: 0,
    limit: 1,
    draft: true,
    select: { title: true },
    where: {
      and: [
        { site: { equals: idOf(merged.site) } },
        { path: { equals: data.path } },
        ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
      ],
    },
  })
  if (docs.length)
    throw new ValidationError({
      errors: [
        {
          path: merged.home ? 'home' : isIndex ? 'categoryIndex' : 'slug',
          message: say(req, errors.pathTaken(data.path, String(docs[0].title))),
        },
      ],
    })
  return data
}

/** Al guardar, la página queda con un bloque por componente de su plantilla; al publicar por primera vez, con su fecha. */
export const composeFromTemplate: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const template = data.template === undefined ? originalDoc?.template : data.template
  data.components = await composed(req, idOf(template), data.components ?? originalDoc?.components)
  if (data._status === 'published' && !data.publishedAt && !originalDoc?.publishedAt)
    data.publishedAt = new Date().toISOString()
  return data
}
