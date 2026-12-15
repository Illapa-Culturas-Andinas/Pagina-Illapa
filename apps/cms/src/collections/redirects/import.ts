import { APIError, type Endpoint } from 'payload'
import { isAdmin, siteIds } from '../../shared/access.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'
import { redirectSource, redirectTarget } from '../../shared/paths.ts'

const maxLines = 5000

export type ParsedRedirects = { rows: { from: string; to: string }[]; rejected: { line: number; text: string }[] }

/**
 * Lee una lista de redirecciones, una por línea: `origen,destino` (también separadas por
 * tabulador o punto y coma, como salen de una hoja de cálculo). El origen puede ser la
 * dirección completa del sitio anterior; el destino, una ruta de este sitio o una dirección
 * de otro dominio. Las líneas que no se entienden se devuelven aparte, sin detener el resto.
 */
export function parseRedirects(text: string): ParsedRedirects {
  const rows = new Map<string, string>()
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
    else rows.set(from, to)
  })
  return { rows: [...rows].map(([from, to]) => ({ from, to })), rejected }
}

/**
 * POST /api/redirects/import { site, text } — crea o actualiza en bloque las redirecciones de
 * un sitio. Sirve para cargar de una vez el mapa de direcciones del sitio anterior.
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
    const { rows, rejected } = parseRedirects(typeof body?.text === 'string' ? body.text : '')
    if (rows.length > maxLines) throw new APIError(say(req, errors.importTooLarge(maxLines)), 413)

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
    // Una sola entrada en el registro de actividad para toda la carga, no una por línea.
    const quiet = { skipActivity: true }
    let created = 0
    let updated = 0
    for (const row of rows) {
      const found = current.get(row.from)
      if (!found) {
        await req.payload.create({
          collection: 'redirects',
          req,
          overrideAccess: true,
          context: quiet,
          data: { site, ...row },
        })
        created++
      } else if (found.to !== row.to) {
        await req.payload.update({
          collection: 'redirects',
          id: found.id,
          req,
          overrideAccess: true,
          context: quiet,
          data: { to: row.to },
        })
        updated++
      }
    }
    return Response.json({ created, updated, unchanged: rows.length - created - updated, rejected })
  },
}
