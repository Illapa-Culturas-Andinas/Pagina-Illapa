import type { Component, ComponentType, Image, Link, PageCard, PublicPage, PublicSite, SiteLocale, TourFacts } from '../../../../packages/contracts/content.ts'
import { componentTypes } from '../../../../packages/contracts/content.ts'
import { richText, safeUrl } from './richText.ts'

/**
 * Proyección del contenido del CMS al contrato público. Funciones puras: reciben
 * documentos ya leídos (con sus relaciones) y devuelven solo los campos del contrato.
 * Nada que no esté aquí sale del CMS.
 */
type Doc = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- documentos de Payload sin tipar

/** Para quién se proyecta: el idioma del sitio y si es una vista previa (admite borradores). */
export type Context = { locale: SiteLocale; draft?: boolean }

const str = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined
const num = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined
const list = <T>(value: unknown): T[] => Array.isArray(value) ? value as T[] : []

/** Imagen con el texto alternativo del idioma del sitio; si falta, el general. */
export function image(media: unknown, context: Context, size: 'card' | 'large' = 'large'): Image | undefined {
  if (!media || typeof media !== 'object') return undefined
  const doc = media as Doc
  const sized = doc.sizes?.[size]?.url ? doc.sizes[size] : doc
  const alt = str(doc.altTranslations?.[context.locale]) ?? doc.alt ?? ''
  return sized.url ? { url: sized.url, alt, width: sized.width ?? 0, height: sized.height ?? 0 } : undefined
}
const images = (value: unknown, context: Context, size: 'card' | 'large' = 'large') => list(value).flatMap(item => image(item, context, size) ?? [])

export function link(value: unknown): Link | undefined {
  const doc = value as Doc | null
  const label = str(doc?.label), url = safeUrl(doc?.url)
  return label && url ? { label, url } : undefined
}
const lines = (value: unknown) => list<Doc>(value).flatMap(row => str(row.text) ?? [])

function facts(block: Doc): TourFacts {
  return { days: num(block.days), nights: num(block.nights), priceFrom: num(block.priceFrom), currency: str(block.currency) ?? 'USD',
    groupSize: str(block.groupSize), maxAltitude: str(block.maxAltitude), difficulty: str(block.difficulty), route: str(block.route) }
}

/** Tarjeta de una página relacionada. Los datos de un tour salen de su componente «Datos del tour». */
export function card(page: Doc, context: Context): PageCard {
  const tourFacts = list<Doc>(page.components).find(block => block.blockType === 'tour-facts' && !block.hidden)
  return { title: page.title, path: page.path, excerpt: str(page.excerpt), image: image(page.image, context, 'card'),
    publishedAt: str(page.publishedAt), category: str(page.category?.title), facts: tourFacts ? facts(tourFacts) : undefined }
}

/** Solo YouTube y Vimeo, y solo su identificador: el editor nunca aporta HTML ni iframes. */
export function video(url: unknown): { provider: 'youtube' | 'vimeo'; videoId: string } | null {
  const value = str(url)
  if (!value) return null
  const youtube = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#].*)?$/.exec(value)
  if (youtube) return { provider: 'youtube', videoId: youtube[1] }
  const vimeo = /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{6,12})(?:[?#].*)?$/.exec(value)
  return vimeo ? { provider: 'vimeo', videoId: vimeo[1] } : null
}

type Projector<T extends ComponentType> = (block: Doc, context: Context) => Omit<Extract<Component, { type: T }>, 'type' | 'id'> | null

const projectors: { [T in ComponentType]: Projector<T> } = {
  hero: (block, context) => str(block.heading) ? { heading: block.heading, text: str(block.text), image: image(block.image, context), buttons: list(block.buttons).flatMap(item => link(item) ?? []) } : null,
  'rich-text': block => { const body = richText(block.body); return body.length ? { heading: str(block.heading), body } : null },
  stats: block => { const items = list<Doc>(block.items).filter(item => str(item.value) && str(item.label)).map(item => ({ value: item.value, label: item.label, text: str(item.text) })); return items.length ? { heading: str(block.heading), items } : null },
  logos: (block, context) => { const items = list<Doc>(block.items).filter(item => str(item.name)).map(item => ({ name: item.name, image: image(item.image, context, 'card') })); return items.length ? { heading: str(block.heading), items } : null },
  features: (block, context) => { const items = list<Doc>(block.items).filter(item => str(item.title)).map(item => ({ title: item.title, text: str(item.text), image: image(item.image, context, 'card'), link: link(item.link) })); return items.length ? { heading: str(block.heading), text: str(block.text), items } : null },
  'page-cards': (block, context) => {
    const items = list<Doc>(block.pages).filter(page => page && typeof page === 'object' && page.path && (context.draft || page._status === 'published')).map(page => card(page, context))
    return items.length ? { heading: str(block.heading), text: str(block.text), style: block.style === 'posts' ? 'posts' : 'tours', items, more: link(block.more) } : null
  },
  cta: (block, context) => str(block.heading) ? { heading: block.heading, text: str(block.text), button: link(block.button), image: image(block.image, context) } : null,
  'tour-facts': block => { const value = facts(block); return value.days || value.priceFrom || value.route ? value : null },
  list: block => { const items = lines(block.items); return items.length ? { heading: str(block.heading), items } : null },
  itinerary: (block, context) => {
    const days = list<Doc>(block.days).filter(day => str(day.title)).map(day => ({ title: day.title, description: str(day.description), meals: str(day.meals),
      accommodation: str(day.accommodation), altitude: str(day.altitude), images: images(day.images, context, 'card') }))
    return days.length ? { heading: str(block.heading), days } : null
  },
  includes: block => { const included = lines(block.included), excluded = lines(block.excluded); return included.length || excluded.length ? { heading: str(block.heading), included, excluded } : null },
  gallery: (block, context) => { const value = images(block.images, context); return value.length ? { heading: str(block.heading), images: value } : null },
  faq: block => { const items = list<Doc>(block.items).filter(item => str(item.question) && str(item.answer)).map(item => ({ question: item.question, answer: item.answer })); return items.length ? { heading: str(block.heading), items } : null },
  image: (block, context) => image(block.image, context) ? { image: image(block.image, context), caption: str(block.caption) } : null,
  contact: (block, context) => ({ heading: str(block.heading), text: str(block.text), advisorName: str(block.advisorName), advisorRole: str(block.advisorRole), advisorImage: image(block.advisorImage, context, 'card') }),
  testimonials: (block, context) => {
    const items = list<Doc>(block.items).filter(item => str(item.quote) && str(item.author)).map(item => ({ quote: item.quote, author: item.author, origin: str(item.origin),
      rating: num(item.rating) ? Math.min(5, Math.max(1, Math.round(item.rating))) : undefined, image: image(item.image, context, 'card') }))
    return items.length ? { heading: str(block.heading), items } : null
  },
  pricing: block => {
    const rows = list<Doc>(block.rows).filter(row => str(row.label) && num(row.price) !== undefined).map(row => ({ label: row.label, price: row.price, note: str(row.note) }))
    return rows.length ? { heading: str(block.heading), text: str(block.text), currency: str(block.currency) ?? 'USD', rows, button: link(block.button) } : null
  },
  map: block => num(block.latitude) !== undefined && num(block.longitude) !== undefined
    ? { heading: str(block.heading), text: str(block.text), latitude: block.latitude, longitude: block.longitude, zoom: num(block.zoom) ?? 11, label: str(block.label) } : null,
  video: block => { const parsed = video(block.url); return parsed ? { heading: str(block.heading), ...parsed, title: str(block.title) ?? str(block.heading) ?? 'Video' } : null },
  table: block => {
    const columns = lines(block.columns)
    // Cada fila tiene exactamente una celda por columna: lo que sobra se descarta y lo que falta queda vacío.
    const rows = list<Doc>(block.rows).map(row => String(row.cells ?? '').split(/\r?\n/).map(cell => cell.trim())).filter(cells => cells.some(Boolean))
      .map(cells => columns.map((_, index) => cells[index] ?? ''))
    return columns.length && rows.length ? { heading: str(block.heading), caption: str(block.caption), columns, rows } : null
  },
  'data-list': block => { const items = list<Doc>(block.items).filter(item => str(item.label) && str(item.value)).map(item => ({ label: item.label, value: item.value })); return items.length ? { heading: str(block.heading), items } : null },
}

/** Componentes visibles y con contenido, en el orden recibido (el de la plantilla). */
export function components(blocks: unknown, context: Context): Component[] {
  return list<Doc>(blocks).flatMap((block, index): Component[] => {
    if (block.hidden || !(componentTypes as readonly string[]).includes(block.blockType)) return []
    const type = block.blockType as ComponentType
    const body = projectors[type](block, context)
    return body ? [{ type, id: String(block.id ?? block.slotId ?? index), ...body } as Component] : []
  })
}

const join = (siteUrl: string, path: string) => siteUrl.replace(/\/+$/, '') + path

/** `site` es el sitio de la página; `translations`, la misma página publicada en otros sitios (con su sitio leído). */
export function page(doc: Doc, site: Doc, translations: Doc[] = [], draft = false): PublicPage {
  const context: Context = { locale: site.locale, draft }
  const category = doc.category && typeof doc.category === 'object' ? { title: doc.category.title, path: doc.category.path } : undefined
  return {
    id: doc.id, title: doc.title, path: doc.path, template: str(doc.template?.key) ?? null,
    excerpt: str(doc.excerpt), image: image(doc.image, context), category, publishedAt: str(doc.publishedAt),
    seo: { title: str(doc.seo?.title) ?? doc.title, description: str(doc.seo?.description) ?? str(doc.excerpt), noindex: Boolean(doc.seo?.noindex) },
    url: join(site.url, doc.path),
    alternates: translations.filter(other => other.site && typeof other.site === 'object' && other.path)
      .map(other => ({ locale: other.site.locale as SiteLocale, url: join(other.site.url, other.path) })),
    components: components(doc.components, context),
  }
}

/** Sin página propia, una categoría se muestra con su portada y el listado de sus páginas publicadas. */
export function categoryPage(category: Doc, pages: Doc[], site: Doc): PublicPage {
  const context: Context = { locale: site.locale }
  const cards = pages.map(item => card(item, context))
  const cover = image(category.image, context)
  const hero: Component[] = cover ? [{ type: 'hero', id: 'category-hero', heading: category.title, text: str(category.description), image: cover, buttons: [] }] : []
  return {
    id: 0, title: category.title, path: category.path, template: 'category', excerpt: str(category.description), image: cover,
    seo: { title: category.title, description: str(category.description), noindex: false },
    url: join(site.url, category.path), alternates: [],
    components: [...hero, ...(cards.length ? [{ type: 'page-cards' as const, id: 'category', style: cards.some(item => item.facts) ? 'tours' as const : 'posts' as const, items: cards }] : [])],
  }
}

/** `all` son todos los sitios de la plataforma: cada mercado enlaza a los demás. */
export function site(doc: Doc, all: Doc[] = [doc]): PublicSite {
  const context: Context = { locale: doc.locale }
  const links = (value: unknown) => list(value).flatMap(item => link(item) ?? [])
  return {
    siteId: doc.siteId, name: doc.name, locale: doc.locale as SiteLocale, tagline: str(doc.tagline), logo: image(doc.logo, context, 'card'),
    menu: list<Doc>(doc.menu).flatMap(item => { const main = link(item); return main ? [{ ...main, children: links(item.children), image: image(item.image, context, 'card'), text: str(item.text) }] : [] }),
    footer: { about: str(doc.footerAbout), legal: str(doc.footerLegal),
      columns: list<Doc>(doc.footerColumns).filter(column => str(column.title)).map(column => ({ title: column.title, links: links(column.links) })) },
    contact: { email: str(doc.email), phone: str(doc.phone), whatsapp: str(doc.whatsapp), address: str(doc.address) },
    social: list<Doc>(doc.social).filter(item => str(item.network) && safeUrl(item.url)).map(item => ({ network: item.network, url: item.url })),
    legalName: str(doc.legalName),
    markets: all.filter(other => str(other.siteId) && str(other.url)).map(other => ({ siteId: other.siteId, locale: other.locale as SiteLocale, name: other.name, url: other.url })),
  }
}
