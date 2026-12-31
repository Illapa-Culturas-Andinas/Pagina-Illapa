import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionAfterLoginHook,
  PayloadRequest,
} from 'payload'
import { contentChanged } from './platformEvents.ts'

/** Registro de actividad: quién hizo qué y cuándo. Lo escriben estos hooks y nadie más;
 * la colección no admite altas, cambios ni bajas por la API. */
export const activityActions = ['login', 'create', 'update', 'publish', 'delete'] as const
export type ActivityAction = (typeof activityActions)[number]

type Entry = { action: ActivityAction; collection: string; documentId?: string; title?: string; site?: unknown }

async function record(req: PayloadRequest, entry: Entry, userId = req.user?.id) {
  if (!userId || req.context.skipActivity) return // trabajos del sistema (siembra, limpieza, redirecciones automáticas)
  const site = entry.site && typeof entry.site === 'object' ? (entry.site as { id: number }).id : entry.site
  await req.payload.create({
    collection: 'activity',
    req,
    overrideAccess: true,
    data: {
      user: userId,
      action: entry.action,
      targetCollection: entry.collection,
      documentId: entry.documentId,
      title: entry.title?.slice(0, 200),
      site: typeof site === 'number' ? site : undefined,
    },
  })
}

const titleOf = (doc: Record<string, unknown>) => String(doc.title ?? doc.name ?? doc.email ?? doc.filename ?? doc.id)

/** Lo que no se ve en las webs: cambiarlo no las refresca. */
const internal = ['users', 'areas']

/** Hooks de actividad de una colección. Los guardados automáticos del borrador no se registran. */
export function tracked(collection: string) {
  const afterChange: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
    if (req.query?.autosave === 'true' || req.query?.autosave === true) return doc
    // Lo que cambia el sitio público (no un borrador, una cuenta ni un área) se avisa a la API, que refresca las webs.
    if (!internal.includes(collection) && doc._status !== 'draft') contentChanged()
    const action: ActivityAction =
      doc._status === 'published' ? 'publish' : operation === 'create' ? 'create' : 'update'
    await record(req, {
      action,
      collection,
      documentId: String(doc.id),
      title: titleOf(doc),
      site: collection === 'sites' ? doc.id : doc.site,
    })
    return doc
  }
  const afterDelete: CollectionAfterDeleteHook = async ({ doc, req }) => {
    if (!internal.includes(collection)) contentChanged()
    await record(req, {
      action: 'delete',
      collection,
      documentId: String(doc.id),
      title: titleOf(doc),
      site: collection === 'sites' ? undefined : doc.site,
    })
    return doc
  }
  return { afterChange: [afterChange], afterDelete: [afterDelete] }
}

export const trackLogin: CollectionAfterLoginHook = async ({ req, user }) => {
  if (req.context.passwordCheck) return user // no es un acceso (collections/users/emailChange.ts)
  await record(
    req,
    { action: 'login', collection: 'users', documentId: String(user.id), title: String(user.email) },
    user.id,
  )
  return user
}
