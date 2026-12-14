import { APIError, type CollectionAfterChangeHook, type CollectionBeforeChangeHook, type Endpoint, type PayloadRequest } from 'payload'
import { idOf, isAdmin, siteIds } from '../access/roles.ts'

const system = { skipActivity: true } // trabajo del sistema: no es una acción de la persona

/** Política de publicación del sitio: si exige aprobación, solo un administrador publica. */
export const requireApproval: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  if (data._status !== 'published') return data
  if (isAdmin(req.user)) return { ...data, reviewRequested: false } // publicada: ya no está pendiente
  if (!req.user) return data // trabajo del sistema (siembra, publicación programada)
  const site = idOf(data.site ?? originalDoc?.site)
  const policy = site ? await req.payload.findByID({ collection: 'sites', id: site, req, overrideAccess: true, depth: 0, select: { requireReview: true } }) : null
  if (policy?.requireReview) throw new APIError('Este sitio requiere aprobación: marque «Lista para revisar», guarde el borrador y un administrador la publicará.', 403)
  return data
}

/** Al publicar una página cuya ruta cambió, la ruta antigua pasa a redirigir a la nueva. */
export const redirectOldPath: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  const from = previousDoc?.path, to = doc.path, site = idOf(doc.site)
  if (doc._status !== 'published' || previousDoc?._status !== 'published' || !from || !to || from === to || !site) return doc
  const inSite = { site: { equals: site } }
  // La ruta nueva deja de ser origen de redirección (evita bucles) y la antigua apunta a la nueva.
  await req.payload.delete({ collection: 'redirects', req, overrideAccess: true, context: system, where: { and: [inSite, { from: { in: [from, to] } }] } })
  await req.payload.update({ collection: 'redirects', req, overrideAccess: true, context: system, where: { and: [inSite, { to: { equals: from } }] }, data: { to } })
  await req.payload.create({ collection: 'redirects', req, overrideAccess: true, context: system, data: { site, from, to } })
  return doc
}

/** El autoguardado crea un borrador al abrir «Crear». Los que se abandonaron sin título se retiran al crear el siguiente. */
export const pruneEmptyDrafts: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
  if (operation !== 'create') return doc
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  await req.payload.delete({ collection: 'pages', req, overrideAccess: true, context: system,
    where: { and: [{ id: { not_equals: doc.id } }, { _status: { equals: 'draft' } }, { title: { exists: false } }, { publishedAt: { exists: false } }, { createdAt: { less_than: hourAgo } }] } })
  return doc
}

/** Quita los identificadores de fila para que la copia cree las suyas. */
function withoutIds<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutIds) as T
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'id').map(([key, item]) => [key, withoutIds(item)])) as T
}

/**
 * POST /api/pages/:id/copy { site } — copia una página a otro sitio como borrador, lista para
 * traducir: misma plantilla, mismos componentes y contenido. Las dos quedan enlazadas como
 * la misma página en distintos idiomas (hreflang). Los enlaces a otras páginas no se copian:
 * cada sitio enlaza las suyas.
 */
export const copyToSite: Endpoint = { path: '/:id/copy', method: 'post', handler: async (req: PayloadRequest) => {
  if (!req.user) throw new APIError('Inicie sesión.', 401)
  const body = await req.json?.().catch(() => null) as { site?: unknown } | null
  const target = Number(body?.site)
  if (!Number.isSafeInteger(target)) throw new APIError('Indique el sitio de destino.', 400)
  if (!isAdmin(req.user) && !siteIds(req.user).includes(target)) throw new APIError('No tiene acceso a ese sitio.', 403)
  // Se lee con los permisos de quien copia: solo copia lo que puede ver.
  const source = await req.payload.findByID({ collection: 'pages', id: String(req.routeParams?.id), req, overrideAccess: false, user: req.user, draft: true, depth: 0 })
  if (idOf(source.site) === target) throw new APIError('La página ya pertenece a ese sitio.', 400)

  const translationKey = source.translationKey || `page-${source.id}`
  if (!source.translationKey) await req.payload.update({ collection: 'pages', id: source.id, req, overrideAccess: true, context: system, data: { translationKey } })
  const existing = await req.payload.find({ collection: 'pages', req, overrideAccess: true, draft: true, depth: 0, limit: 1, select: { title: true },
    where: { and: [{ site: { equals: target } }, { translationKey: { equals: translationKey } }] } })
  if (existing.docs[0]) throw new APIError(`Esta página ya tiene copia en ese sitio: «${existing.docs[0].title}».`, 409)

  const home = Boolean(source.home) && !(await req.payload.count({ collection: 'pages', req, overrideAccess: true, where: { and: [{ site: { equals: target } }, { path: { equals: '/' } }] } })).totalDocs
  const components = withoutIds(source.components ?? []).map(block => block.blockType === 'page-cards' ? { ...block, pages: [] } : block)
  const copy = await req.payload.create({ collection: 'pages', req, overrideAccess: true, draft: true, data: {
    title: source.title, site: target, template: idOf(source.template), home, slug: home ? undefined : source.slug, components,
    excerpt: source.excerpt, image: idOf(source.image), seo: withoutIds(source.seo), translationKey, _status: 'draft',
  } as never })
  return Response.json({ id: copy.id })
} }
