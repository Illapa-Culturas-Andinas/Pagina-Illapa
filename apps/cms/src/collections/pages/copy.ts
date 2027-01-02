import { APIError, type Endpoint, type PayloadRequest, type RequiredDataFromCollectionSlug } from 'payload'
import { idOf, isAdmin, siteIds } from '../../shared/access.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'

/** Quita los identificadores de fila para que la copia cree las suyas. */
function withoutIds<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutIds) as T
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'id')
      .map(([key, item]) => [key, withoutIds(item)]),
  ) as T
}

/**
 * Anota en la página original la clave que la enlaza con sus traducciones, en la página y en sus
 * versiones. Va directo a la base: guardarla por Payload crearía una versión nueva a partir de la
 * última, y una página publicada con un borrador pendiente dejaría de estar publicada.
 */
export async function linkTranslation(
  { payload }: Pick<PayloadRequest, 'payload'>,
  id: number,
  translationKey: string,
) {
  const { pool } = payload.db
  await pool.query('UPDATE pages SET translation_key = $2 WHERE id = $1', [id, translationKey])
  await pool.query('UPDATE _pages_v SET version_translation_key = $2 WHERE parent_id = $1', [id, translationKey])
}

/**
 * POST /api/pages/:id/copy { site } — copia una página a otro sitio como borrador, lista para
 * traducir: misma plantilla, mismos componentes y contenido. Las dos quedan enlazadas como
 * la misma página en distintos idiomas (hreflang). Los enlaces a otras páginas no se copian:
 * cada sitio enlaza las suyas.
 */
export const copyToSite: Endpoint = {
  path: '/:id/copy',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    if (!req.user) throw new APIError(say(req, errors.signIn), 401)
    const body = (await req.json?.().catch(() => null)) as { site?: unknown } | null
    const target = Number(body?.site)
    if (!Number.isSafeInteger(target)) throw new APIError(say(req, errors.targetSite), 400)
    if (!isAdmin(req.user) && !siteIds(req.user).includes(target))
      throw new APIError(say(req, errors.noSiteAccess), 403)
    // Se lee con los permisos de quien copia: solo copia lo que puede ver.
    const source = await req.payload.findByID({
      collection: 'pages',
      id: String(req.routeParams?.id),
      req,
      overrideAccess: false,
      user: req.user,
      draft: true,
      depth: 0,
    })
    if (idOf(source.site) === target) throw new APIError(say(req, errors.alreadyInSite), 400)

    const translationKey = source.translationKey || `page-${source.id}`
    if (!source.translationKey) await linkTranslation(req, source.id, translationKey)
    const existing = await req.payload.find({
      collection: 'pages',
      req,
      overrideAccess: true,
      draft: true,
      depth: 0,
      limit: 1,
      select: { title: true },
      where: { and: [{ site: { equals: target } }, { translationKey: { equals: translationKey } }] },
    })
    if (existing.docs[0]) throw new APIError(say(req, errors.copyExists(String(existing.docs[0].title))), 409)

    const home =
      Boolean(source.home) &&
      !(
        await req.payload.count({
          collection: 'pages',
          req,
          overrideAccess: true,
          where: { and: [{ site: { equals: target } }, { path: { equals: '/' } }] },
        })
      ).totalDocs
    const components = withoutIds(source.components ?? []).map(block =>
      block.blockType === 'page-cards' ? { ...block, pages: [] } : block,
    )
    const copy = await req.payload.create({
      collection: 'pages',
      req,
      overrideAccess: true,
      draft: true,
      data: {
        title: source.title,
        site: target,
        template: idOf(source.template),
        home,
        slug: home ? undefined : source.slug,
        components,
        excerpt: source.excerpt,
        image: idOf(source.image),
        // Cada mercado busca con sus palabras: la búsqueda principal no se copia.
        seo: { ...withoutIds(source.seo), keyword: null },
        teamNotes: source.teamNotes,
        translationKey,
        _status: 'draft',
      } as RequiredDataFromCollectionSlug<'pages'>,
    })
    return Response.json({ id: copy.id })
  },
}
