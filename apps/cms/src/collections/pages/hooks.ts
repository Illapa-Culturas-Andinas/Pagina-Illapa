import {
  APIError,
  ValidationError,
  type CollectionBeforeValidateHook,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
} from 'payload'
import { idOf, isAdmin } from '../../shared/access.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'
import { pagePath, reservedSegments, slugify } from '../../shared/paths.ts'
import { composed } from './compose.ts'

const system = { skipActivity: true } // trabajo del sistema: no es una acción de la persona

/** Política de publicación del sitio: si exige aprobación, solo un administrador publica. */
export const requireApproval: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  if (data._status !== 'published') return data
  if (isAdmin(req.user)) return { ...data, reviewRequested: false } // publicada: ya no está pendiente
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
  data.slug = slugify(data.slug || merged.slug || merged.title || '')
  if (!merged.home && !data.slug) return data // borrador aún sin título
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
  if (!merged.home && !category && reservedSegments.includes(data.slug))
    throw new ValidationError({ errors: [{ path: 'slug', message: say(req, errors.reservedSlug) }] })
  data.path = pagePath({ home: merged.home, slug: data.slug }, category?.path ?? null)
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
          path: merged.home ? 'home' : 'slug',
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
