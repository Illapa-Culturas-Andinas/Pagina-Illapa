import { APIError, type Endpoint, type PayloadRequest, type Where } from 'payload'
import { pageContext } from '../../admin/assistant/fields.ts'
import { linkedPaths, linkIdeas, twins, type Linkable } from '../../admin/seo/links.ts'
import { idOf } from '../../shared/access.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'

/** Las direcciones que responden en cada sitio: páginas publicadas, categorías y redirecciones. */
export async function livePaths(req: PayloadRequest, where: Where): Promise<Map<number, Set<string>>> {
  const all = { req, where, overrideAccess: false, user: req.user, depth: 0, pagination: false } as const
  const [pages, categories, redirects] = await Promise.all([
    req.payload.find({
      ...all,
      collection: 'pages',
      where: { and: [where, { _status: { equals: 'published' } }] },
      select: { site: true, path: true },
    }),
    req.payload.find({ ...all, collection: 'categories', select: { site: true, path: true } }),
    req.payload.find({ ...all, collection: 'redirects', select: { site: true, from: true } }),
  ])
  const live = new Map<number, Set<string>>()
  const add = (site: unknown, path: string | null | undefined) => {
    const id = idOf(site)
    if (id && path) live.set(id, (live.get(id) ?? new Set(['/'])).add(path))
  }
  for (const { site, path } of [...pages.docs, ...categories.docs]) add(site, path)
  for (const { site, from } of redirects.docs) add(site, from)
  return live
}

/** Lo que enseña la ficha de una página sobre sus enlaces y las páginas que se pisan con ella. */
export type PageLinks = {
  broken: string[]
  /** Cuántas páginas la enlazan desde sus textos. */
  linkedFrom: number
  ideas: Linkable[]
  mentions: Linkable[]
  repeated: Linkable[]
  rivals: Linkable[]
}

const everything = { fields: 2000, chars: 20_000 }

/** GET /api/pages/:id/links — los enlaces de una página dentro de su sitio, según lo último guardado. */
export const pageLinks: Endpoint = {
  path: '/:id/links',
  method: 'get',
  handler: async (req: PayloadRequest) => {
    if (!req.user) throw new APIError(say(req, errors.signIn), 401)
    const mine = { req, overrideAccess: false, user: req.user, depth: 0, draft: true } as const
    const page = await req.payload.findByID({ ...mine, collection: 'pages', id: String(req.routeParams?.id) })
    const site = idOf(page.site) ?? 0
    const inSite: Where = { site: { equals: site } }
    const [{ url }, { docs }, live] = await Promise.all([
      req.payload.findByID({ ...mine, collection: 'sites', id: site, select: { url: true } }),
      req.payload.find({
        ...mine,
        collection: 'pages',
        where: inSite,
        pagination: false,
        select: { title: true, path: true, excerpt: true, seo: true, components: true },
      }),
      livePaths(req, inSite),
    ])
    const paths = live.get(site) ?? new Set<string>()
    const brief = (other: (typeof docs)[number]): Linkable => ({
      id: other.id,
      title: other.title,
      path: other.path ?? '',
      keyword: other.seo?.keyword,
    })
    const textOf = (other: object) =>
      pageContext(other as Record<string, unknown>, null, everything)
        .map(({ text }) => text)
        .join(' ')
    const links = new Set(linkedPaths(page.components, url))
    // La portada se enlaza desde el menú: no hace falta proponerla.
    const others = docs.filter(
      other => other.id !== page.id && other.path && other.path !== '/' && paths.has(other.path),
    )
    const from = others.filter(other => page.path && linkedPaths(other.components, url).includes(page.path))
    const same = twins(docs).get(page.id)
    const here = brief(page as (typeof docs)[number])
    return Response.json({
      broken: [...links].filter(path => !paths.has(path)),
      linkedFrom: from.length,
      ideas: linkIdeas(
        textOf(page),
        others.filter(other => !links.has(other.path ?? '') && !other.seo?.noindex).map(brief),
      ),
      mentions:
        here.path && here.path !== '/' && paths.has(here.path)
          ? others
              .filter(other => !from.includes(other) && linkIdeas(textOf(other), [here]).length)
              .slice(0, 6)
              .map(brief)
          : [],
      repeated: (same?.repeated ?? []).map(brief),
      rivals: (same?.rivals ?? []).map(brief),
    } satisfies PageLinks)
  },
}
