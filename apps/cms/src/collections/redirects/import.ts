import { APIError, type Endpoint, type PayloadRequest, type Where } from 'payload'
import { isAdmin, siteIds } from '../../shared/access.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'
import { redirectSource, redirectTarget } from '../../shared/paths.ts'

const maxLines = 5000

export type RedirectRow = { from: string; to: string; line: number }
export type ParsedRedirects = { rows: RedirectRow[]; rejected: { line: number; text: string }[] }

/**
 * Lee una lista de redirecciones, una por línea: `origen,destino` (también separadas por
 * tabulador o punto y coma, como salen de una hoja de cálculo). El origen puede ser la
 * dirección completa del sitio anterior; el destino, una ruta de este sitio o una dirección
 * de otro dominio. Las líneas que no se entienden se devuelven aparte, sin detener el resto.
 */
export function parseRedirects(text: string): ParsedRedirects {
  const rows = new Map<string, RedirectRow>()
  const rejected: ParsedRedirects['rejected'] = []
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim()
    if (!line || line.startsWith('#')) return
    const [first, second, ...rest] = line.split(/[,;\t]/).map(cell => cell.trim().replace(/^"|"$/g, ''))
    // Una dirección empieza por «/» o por «https://»: así una palabra suelta nunca pasa por ruta.
    const isAddress = (cell: string | undefined): cell is string => /^(\/|https?:\/\/)/i.test(cell ?? '')
    const from = isAddress(first) ? redirectSource(first) : null
    const to = isAddress(second) ? redirectTarget(second) : null
    // Una cabecera de hoja de cálculo («origen,destino») no es una redirección: se ignora en silencio.
    if (index === 0 && !isAddress(first)) return
    if (!from || !to || rest.length || from === to) rejected.push({ line: index + 1, text: line.slice(0, 200) })
    else rows.set(from, { from, to, line: index + 1 })
  })
  return { rows: [...rows.values()], rejected }
}

/** Ruta de este sitio a la que lleva un destino; `null` si sale a otro dominio. */
function ownPath(to: string, siteUrl: string): string | null {
  if (to.startsWith('/')) return to
  const base = siteUrl.replace(/\/+$/, '')
  return to.startsWith(`${base}/`) ? redirectSource(to.slice(base.length)) : null
}

/**
 * Lleva cada redirección directamente a su destino final, en un solo salto, siguiendo las de la
 * misma carga y las ya guardadas (`saved`, origen → destino). Las que vuelven sobre sí mismas se
 * devuelven aparte: dejarían la dirección sin abrir. En `published` están las rutas con página
 * propia: la página gana a la redirección, así que el recorrido termina en ellas.
 */
export function resolveRedirects(
  rows: RedirectRow[],
  saved: ReadonlyMap<string, string>,
  siteUrl: string,
  published: ReadonlySet<string> = new Set(),
): { rows: RedirectRow[]; loops: number[] } {
  const all = new Map([...saved, ...rows.map(row => [row.from, row.to] as const)])
  const resolved: RedirectRow[] = []
  const loops: number[] = []
  for (const row of rows) {
    const seen = new Set([row.from])
    let to = row.to
    let path = ownPath(to, siteUrl)
    while (path && !seen.has(path) && !published.has(path)) {
      const next = all.get(path)
      if (!next) break
      seen.add(path)
      to = next
      path = ownPath(to, siteUrl)
    }
    if (path && seen.has(path)) loops.push(row.line)
    else resolved.push({ ...row, to })
  }
  return { rows: resolved, loops }
}

/** De estas rutas, las que ya tienen página publicada o categoría en el sitio. */
export async function pathsInUse(req: PayloadRequest, site: number, paths: string[]): Promise<Set<string>> {
  if (!paths.length) return new Set()
  const at: Where[] = [{ site: { equals: site } }, { path: { in: paths } }]
  const query = { req, overrideAccess: true, depth: 0, pagination: false, select: { path: true } } as const
  const [pages, categories] = await Promise.all([
    req.payload.find({ collection: 'pages', ...query, where: { and: [...at, { _status: { equals: 'published' } }] } }),
    req.payload.find({ collection: 'categories', ...query, where: { and: at } }),
  ])
  return new Set([...pages.docs, ...categories.docs].flatMap(doc => (doc.path ? [doc.path] : [])))
}

/**
 * POST /api/redirects/import { site, text } — crea o actualiza en bloque las redirecciones de
 * un sitio. Sirve para cargar de una vez el mapa de direcciones del sitio anterior.
 * `loops` son las líneas que forman un bucle: no se cargan.
 */
export const importRedirects: Endpoint = {
  path: '/import',
  method: 'post',
  handler: async req => {
    if (!req.user) throw new APIError(say(req, errors.signIn), 401)
    const body = (await req.json?.().catch(() => null)) as { site?: unknown; text?: unknown } | null
    const site = Number(body?.site)
    if (!Number.isSafeInteger(site)) throw new APIError(say(req, errors.targetSite), 400)
    if (!isAdmin(req.user) && !siteIds(req.user).includes(site)) throw new APIError(say(req, errors.noSiteAccess), 403)
    const { rows: parsed, rejected } = parseRedirects(typeof body?.text === 'string' ? body.text : '')
    if (parsed.length > maxLines) throw new APIError(say(req, errors.importTooLarge(maxLines)), 413)

    const existing = await req.payload.find({
      collection: 'redirects',
      req,
      overrideAccess: true,
      depth: 0,
      limit: 20_000,
      pagination: false,
      select: { from: true, to: true },
      where: { site: { equals: site } },
    })
    const current = new Map(existing.docs.map(doc => [doc.from, doc]))
    const { url } = await req.payload.findByID({
      collection: 'sites',
      id: site,
      req,
      overrideAccess: true,
      depth: 0,
      select: { url: true },
    })
    const saved = new Map(existing.docs.map(doc => [doc.from, doc.to]))
    const sources = [...new Set([...saved.keys(), ...parsed.map(row => row.from)])]
    const { rows, loops } = resolveRedirects(parsed, saved, url, await pathsInUse(req, site, sources))
    // Una sola entrada en el registro de actividad para toda la carga, no una por línea.
    const quiet = { skipActivity: true }
    let created = 0
    let updated = 0
    for (const { from, to } of rows) {
      const found = current.get(from)
      if (!found) {
        await req.payload.create({
          collection: 'redirects',
          req,
          overrideAccess: true,
          context: quiet,
          data: { site, from, to },
        })
        created++
      } else if (found.to !== to) {
        await req.payload.update({
          collection: 'redirects',
          id: found.id,
          req,
          overrideAccess: true,
          context: quiet,
          data: { to },
        })
        updated++
      }
    }
    return Response.json({ created, updated, unchanged: rows.length - created - updated, rejected, loops })
  },
}
