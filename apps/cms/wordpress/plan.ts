import type { SiteLocale } from '@platform/contracts/content'
import { slugFrom } from '../src/shared/paths.ts'
import { convert, missingWords, type Links } from './convert.ts'
import type { Block, Entry, Snapshot, SourceImage, Warning } from './types.ts'

/**
 * Decide qué se crea en cada sitio a partir de la copia de WordPress: categorías según los tramos
 * de la dirección, y una página por publicación con la misma ruta que tenía. Función pura.
 */
export type PlannedCategory = { path: string; slug: string; parent: string | null; title: string; description?: string }
export type PlannedPage = {
  id: number
  locale: SiteLocale
  source: string
  path: string
  slug: string
  category: string | null
  /** La publicación está en la misma dirección que una categoría: es su portada. */
  categoryIndex: boolean
  translationKey: string
  title: string
  seo?: Entry['seo']
  publishedAt: string
  image?: SourceImage
  blocks: Block[]
  warnings: Warning[]
}
export type PlannedSite = { categories: PlannedCategory[]; pages: PlannedPage[] }
/** Publicación que no se importa, y por qué. */
export type Pending = { source: string; path: string; locale: SiteLocale; reason: string }
export type Plan = { sites: Record<SiteLocale, PlannedSite>; pending: Pending[] }

const locales: SiteLocale[] = ['en', 'es', 'pt']

/** Ruta sin el prefijo de idioma: `/es/blog/x/` → español, `/blog/x/`. El inglés no lleva prefijo. */
export function locate(url: string, origin: string): { locale: SiteLocale; path: string } | null {
  let parsed: URL
  try {
    parsed = new URL(url, origin)
  } catch {
    return null
  }
  const host = (value: string) => value.replace(/^www\./, '')
  if (host(parsed.host) !== host(new URL(origin).host)) return null
  const segments = decodeURI(parsed.pathname).split('/').filter(Boolean)
  const prefix = segments[0] === 'es' || segments[0] === 'pt' ? (segments.shift() as SiteLocale) : 'en'
  return { locale: prefix, path: segments.length ? `/${segments.join('/')}/` : '/' }
}

const keyOf = (place: { locale: SiteLocale; path: string }) => `${place.locale} ${place.path}`
const parentOf = (path: string) => {
  const parent = path.replace(/[^/]+\/$/, '')
  return parent === '/' ? null : parent
}
const titleFromSlug = (slug: string) => slug.replace(/-/g, ' ').replace(/^./, letter => letter.toUpperCase())

/** Reescribe un enlace: ruta propia dentro del idioma, dirección completa hacia otro; el resto, igual. */
export function linker(snapshot: Snapshot, locale: SiteLocale, siteUrls: Record<SiteLocale, string>): Links {
  const { origin } = snapshot
  const known = new Set(
    [...snapshot.entries, ...snapshot.sections].flatMap(item => {
      const place = locate(item.url, origin)
      return place ? [keyOf(place)] : []
    }),
  )
  const redirects = new Map<string, string>()
  for (const { from, to } of snapshot.redirects) {
    const place = locate(from.startsWith('http') ? from : `/${from.replace(/^\/+/, '')}`, origin)
    if (place) redirects.set(keyOf(place), to)
  }
  return href => {
    if (/^(mailto:|tel:)/i.test(href)) return { url: href }
    if (href.startsWith('#')) return { url: href }
    if (/^(javascript|data):/i.test(href)) return null
    let place = locate(href, origin)
    if (!place) return /^https?:\/\//i.test(href) ? { url: href } : null
    // Una redirección antigua se sigue hasta la página final; una página publicada gana a su redirección.
    for (let hop = 0; hop < 10 && !known.has(keyOf(place)); hop++) {
      const next = redirects.get(keyOf(place))
      if (!next) break
      const target = locate(next, origin)
      if (!target) return { url: next }
      place = target
    }
    if (place.path.startsWith('/wp-content/')) return { url: new URL(href, origin).toString(), broken: true }
    const hash = /#[\w-]+$/.exec(href)?.[0] ?? ''
    const url = (place.locale === locale ? '' : siteUrls[place.locale].replace(/\/+$/, '')) + place.path + hash
    return known.has(keyOf(place)) || place.path === '/' ? { url } : { url, broken: true }
  }
}

export function planImport(snapshot: Snapshot, siteUrls: Record<SiteLocale, string>): Plan {
  const sites = Object.fromEntries(
    locales.map(locale => [locale, { categories: [], pages: [] }]),
  ) as unknown as Plan['sites']
  const pending: Pending[] = []
  const sections = new Map(snapshot.sections.map(item => [keyOf(locate(item.url, snapshot.origin)!), item]))
  const placed = snapshot.entries.flatMap(entry => {
    const place = locate(entry.url, snapshot.origin)
    return place ? [{ entry, ...place }] : []
  })
  const byKey = new Map(placed.map(item => [keyOf(item), item]))

  for (const locale of locales) {
    const links = linker(snapshot, locale, siteUrls)
    const own = placed.filter(item => item.locale === locale)
    const ready = own.filter(({ entry, path }) => {
      const reason =
        path === '/'
          ? 'es la portada'
          : !entry.html.trim()
            ? 'hecha con el constructor visual: su contenido no está en el editor'
            : null
      if (reason) pending.push({ source: entry.url, path, locale, reason })
      return !reason
    })

    const paths = new Set<string>()
    for (const { path } of ready) for (let parent = parentOf(path); parent; parent = parentOf(parent)) paths.add(parent)
    sites[locale].categories = [...paths]
      .sort((a, b) => a.length - b.length)
      .map(path => {
        const slug = path.split('/').filter(Boolean).at(-1)!
        const section = sections.get(`${locale} ${path}`)
        const title = byKey.get(`${locale} ${path}`)?.entry.title ?? section?.heading
        return {
          path,
          slug,
          parent: parentOf(path),
          title: title || titleFromSlug(slug),
          description: section?.description,
        }
      })

    for (const { entry, path } of ready) {
      const slug = path.split('/').filter(Boolean).at(-1)!
      const categoryIndex = paths.has(path)
      const { blocks, warnings } = convert(entry.html, links)
      const missing = missingWords(entry.html, blocks)
      if (missing.length) warnings.push({ kind: 'texto-perdido', detail: missing.slice(0, 40).join(' ') })
      if (slugFrom(slug, '') !== slug)
        warnings.push({ kind: 'direccion-cambia', detail: `${slug} → ${slugFrom(slug, '')}` })
      if (!entry.seo) warnings.push({ kind: 'sin-datos-seo', detail: 'la página no abría al hacer la copia' })
      sites[locale].pages.push({
        id: entry.id,
        locale,
        source: entry.url,
        path,
        slug,
        category: categoryIndex ? path : parentOf(path),
        categoryIndex,
        translationKey: `wp-${Math.min(entry.id, ...Object.values(entry.translations))}`,
        title: entry.title,
        seo: entry.seo,
        publishedAt: entry.publishedAt,
        image: entry.image && { url: entry.image.url, alt: entry.image.alt },
        blocks,
        warnings,
      })
    }
  }
  return { sites, pending }
}
