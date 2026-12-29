import type { SiteLocale } from '@platform/contracts/content'
import { slugFrom } from '../src/shared/paths.ts'
import { builderPage, type BuilderPage } from './builder.ts'
import { blocksText, convert, missingWords, type Converted, type Links } from './convert.ts'
import { homeOf } from './home.ts'
import { navigationOf, type Navigation } from './navigation.ts'
import { tourOf } from './tour.ts'
import type { Block, CardSource, Entry, Snapshot, SourceImage, Warning } from './types.ts'

/**
 * Decide qué se crea en cada sitio a partir de la copia de WordPress: categorías según los tramos
 * de la dirección, y una página por publicación con la misma ruta que tenía. Función pura.
 */
export type PlannedCategory = { path: string; slug: string; parent: string | null; title: string; description?: string }
export type TemplateKey = 'home' | 'article' | 'tour' | 'category' | 'claims'
export type PlannedPage = {
  id: number
  locale: SiteLocale
  source: string
  path: string
  slug: string
  template: TemplateKey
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
/** `navigation` falta si no hay copia de la portada: de ella salen el menú y el pie. */
export type PlannedSite = { categories: PlannedCategory[]; pages: PlannedPage[]; navigation?: Navigation }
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
/** Tramos de la dirección que en su idioma llevan tilde. */
const accented: Record<string, string> = { atracoes: 'Atrações' }
const titleFromSlug = (slug: string) =>
  accented[slug] ?? slug.replace(/-/g, ' ').replace(/^./, letter => letter.toUpperCase())

/**
 * Reescribe un enlace: ruta propia dentro del idioma, dirección completa hacia otro; el resto, igual. Si lleva a la
 * versión en otro idioma de una página que existe en el propio, lleva a la propia: así no saca al lector de su web.
 */
export function linker(snapshot: Snapshot, locale: SiteLocale, siteUrls: Record<SiteLocale, string>): Links {
  const { origin } = snapshot
  const known = new Set(
    [...snapshot.entries, ...snapshot.sections].flatMap(item => {
      const place = locate(item.url, origin)
      return place ? [keyOf(place)] : []
    }),
  )
  const urls = new Map(snapshot.entries.map(entry => [entry.id, entry.url]))
  const ownVersion = new Map(
    snapshot.entries.flatMap(entry => {
      const place = entry.locale !== locale && locate(entry.url, origin)
      const url = urls.get(entry.translations[locale] ?? 0)
      const own = url && locate(url, origin)
      return place && own ? [[keyOf(place), own] as const] : []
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
    place = ownVersion.get(keyOf(place)) ?? place
    if (place.path.startsWith('/wp-content/')) return { url: new URL(href, origin).toString(), broken: true }
    const hash = /#[\w-]+$/.exec(href)?.[0] ?? ''
    const url = (place.locale === locale ? '' : siteUrls[place.locale].replace(/\/+$/, '')) + place.path + hash
    return known.has(keyOf(place)) || place.path === '/' ? { url } : { url, broken: true }
  }
}

/** WordPress cortaba a media frase las descripciones que nadie escribió: se dejan en su última frase entera. */
export function wholeSentence(text: string): string {
  const value = text.trim()
  if (/[.!?…»")]$/.test(value)) return value
  const whole = /^.*[^\s.]{3,}[.!?](?=\s)/s.exec(value)?.[0]
  if (whole && whole.length >= 60) return whole
  // Sin una frase entera que baste, se quita la última palabra, que puede estar partida, y las que quedan colgando.
  return value.length < 140 ? value : `${value.replace(/[\s,;:]+\S*$/, '').replace(/(?:[\s,;:]+\S{1,3})+$/, '')}…`
}

type Content = Converted & { template: TemplateKey; listing?: BuilderPage }

/** El libro de reclamaciones: su formulario lo pone la web en las páginas de esa plantilla. */
const claims = /reclam|claim|queixa/i
/** Un listado solo lleva una introducción sobre sus tarjetas; con más texto, es una página que además enlaza otras. */
const introLength = 600
const relatedTitle: Record<SiteLocale, string> = {
  en: 'Related trips',
  es: 'Viajes relacionados',
  pt: 'Viagens relacionadas',
}

/** Artículos y atractivos ofrecen tours afines, que el CMS elige solo: en el original, quien los leía no llegaba a ninguno. */
const relatedTours = (locale: SiteLocale): Block => ({
  blockType: 'page-cards',
  heading: relatedTitle[locale],
  style: 'tours',
  layout: 'carousel',
  source: 'auto',
  autoFrom: 'related',
  autoLimit: 8,
})

/** Contenido de una publicación: del editor si lo tiene; si no, de la página tal como se veía. */
function contentOf(entry: Entry, path: string, html: string | undefined, links: Links): Content | null {
  if (entry.html.trim()) {
    const { blocks, warnings } = convert(entry.html, links)
    const missing = missingWords(entry.html, blocks)
    if (missing.length) warnings.push({ kind: 'texto-perdido', detail: missing.slice(0, 40).join(' ') })
    // Las páginas sin sección son legales, proyectos o contacto: ahí no se ofrecen.
    if (parentOf(path)) blocks.push(relatedTours(entry.locale))
    return { blocks, warnings, template: 'article' }
  }
  if (!html) return null
  const tour = tourOf(html, entry.locale, links)
  if (tour) return { ...tour, template: 'tour' }
  const page = builderPage(html, links)
  if (!page) return null
  const { blocks, warnings, cards, hasForm } = page
  if (cards.length && blocksText(blocks).length < introLength)
    return { blocks, warnings, template: 'category', listing: page }
  if (claims.test(entry.url)) return { blocks, warnings, template: 'claims' }
  const pages: Block = {
    blockType: 'page-cards',
    heading: relatedTitle[entry.locale],
    style: 'tours',
    layout: 'carousel',
    source: 'manual',
    pages: cards.slice(0, maxCards),
  }
  return {
    blocks: [...blocks, ...(hasForm ? [{ blockType: 'contact' } as const] : []), ...(cards.length ? [pages] : [])],
    warnings,
    template: 'article',
  }
}

/** Páginas elegidas a mano que admite un componente de tarjetas, y las que muestra uno automático. */
const maxCards = 24
const maxAuto = 48

/**
 * `htmlOf` da la página publicada de una entrada, tal como la guardó la copia: hace falta para las que se
 * hicieron con el constructor visual, cuyo contenido no está en el editor.
 */
export function planImport(
  snapshot: Snapshot,
  siteUrls: Record<SiteLocale, string>,
  htmlOf: (id: number) => string | undefined = () => undefined,
): Plan {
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
    const homeContent = (html?: string): Content | null => {
      const home = html ? homeOf(html, locale, links) : null
      return home && { ...home, template: 'home' }
    }
    const ready = own.flatMap(({ entry, path }) => {
      const html = htmlOf(entry.id)
      const content = path === '/' ? homeContent(html) : contentOf(entry, path, html, links)
      if (content) return [{ entry, path, content }]
      const reason =
        path === '/'
          ? 'portada sin la copia de su página o con otra estructura: compóngala en el panel'
          : entry.seo
            ? 'vacía: ni el editor ni la página publicada tienen contenido'
            : 'no abría al hacer la copia y su contenido no está en el editor'
      pending.push({ source: entry.url, path, locale, reason })
      return []
    })
    const isTour = new Set(ready.filter(item => item.content.template === 'tour').map(item => item.path))

    /** Un listado se rehace con su título, su introducción y sus tarjetas. */
    const listingOf = (page: BuilderPage, entry: Entry, path: string): Block[] => {
      const own = ready.filter(item => parentOf(item.path) === path).length
      // Si son las páginas de su propia categoría, el listado se mantiene solo: un tour nuevo aparece sin tocarlo.
      const source: CardSource =
        own >= page.cards.length
          ? { source: 'auto', autoFrom: 'category', category: path, autoLimit: maxAuto }
          : { source: 'manual', pages: page.cards.slice(0, maxCards) }
      return [
        {
          blockType: 'hero',
          heading: page.heading || entry.title,
          text: blocksText(page.blocks).trim() || undefined,
          image: entry.image && { url: entry.image.url, alt: entry.image.alt },
        },
        {
          blockType: 'page-cards',
          style: page.cards.some(card => isTour.has(card)) ? 'tours' : 'posts',
          layout: 'grid',
          ...source,
        },
      ]
    }

    const paths = new Set<string>()
    for (const { path } of ready) for (let parent = parentOf(path); parent; parent = parentOf(parent)) paths.add(parent)
    sites[locale].categories = [...paths]
      .sort((a, b) => a.length - b.length)
      .map(path => {
        const slug = path.split('/').filter(Boolean).at(-1)!
        const section = sections.get(`${locale} ${path}`)
        const entry = byKey.get(`${locale} ${path}`)?.entry
        const title = entry?.title ?? section?.heading
        return {
          path,
          slug,
          parent: parentOf(path),
          title: title || titleFromSlug(slug),
          // La publicación vacía de esa dirección no se importa, pero su descripción sirve al listado.
          description:
            section?.description ?? (ready.some(item => item.path === path) ? undefined : entry?.seo?.description),
        }
      })

    for (const { entry, path, content } of ready) {
      const slug = path.split('/').filter(Boolean).at(-1) ?? ''
      const categoryIndex = paths.has(path)
      const { warnings, template, listing } = content
      const blocks = listing ? listingOf(listing, entry, path) : content.blocks
      if (slugFrom(slug, '') !== slug)
        warnings.push({ kind: 'direccion-cambia', detail: `${slug} → ${slugFrom(slug, '')}` })
      if (!entry.seo) warnings.push({ kind: 'sin-datos-seo', detail: 'la página no abría al hacer la copia' })
      sites[locale].pages.push({
        id: entry.id,
        locale,
        source: entry.url,
        path,
        slug,
        template,
        category: categoryIndex ? path : parentOf(path),
        categoryIndex,
        translationKey: `wp-${Math.min(entry.id, ...Object.values(entry.translations))}`,
        title: entry.title,
        seo: entry.seo && {
          ...entry.seo,
          description: entry.seo.description && wholeSentence(entry.seo.description),
        },
        publishedAt: entry.publishedAt,
        image: entry.image && { url: entry.image.url, alt: entry.image.alt },
        blocks,
        warnings,
      })
    }

    const front = own.find(item => item.path === '/')
    const frontHtml = front && htmlOf(front.entry.id)
    // Una página sin sección no sale en ningún listado: si tampoco la enlaza un texto, irá al pie.
    const texts = JSON.stringify(ready.map(item => item.content.blocks))
    const loose = ready.filter(
      ({ path, entry, content }) =>
        path !== '/' &&
        !parentOf(path) &&
        !paths.has(path) &&
        !entry.seo?.noindex &&
        (content.template === 'claims' || !texts.includes(`"${path}"`)),
    )
    const roots = sites[locale].categories.filter(category => !category.parent)
    const published = new Set([...ready.map(item => item.path), ...paths])
    const menuLinks: Links = href => {
      const target = links(href)
      return target && published.has(target.url) ? target : null
    }
    if (frontHtml)
      sites[locale].navigation =
        navigationOf(frontHtml, locale, menuLinks, {
          sections: roots.map(({ path, slug }) => ({ label: titleFromSlug(slug), url: path })),
          loose: loose.map(({ entry, path }) => ({ label: entry.title, url: path })),
        }) ?? undefined
  }
  return { sites, pending }
}
