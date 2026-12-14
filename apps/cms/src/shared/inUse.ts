import { APIError, type CollectionBeforeDeleteHook, type CollectionSlug } from 'payload'
import { say, type Label } from './i18n.ts'

/**
 * Impide borrar un documento del que dependen otros (una plantilla con páginas, una categoría
 * con contenido, un sitio con páginas): primero hay que mover o borrar lo que lo usa.
 */
export function refuseIfUsed(
  uses: { collection: CollectionSlug; field: string }[],
  message: Label,
): CollectionBeforeDeleteHook {
  return async ({ id, req }) => {
    for (const { collection, field } of uses) {
      const { totalDocs } = await req.payload.count({
        collection,
        req,
        overrideAccess: true,
        where: { [field]: { equals: id } },
      })
      if (totalDocs) throw new APIError(say(req, message), 409)
    }
  }
}
