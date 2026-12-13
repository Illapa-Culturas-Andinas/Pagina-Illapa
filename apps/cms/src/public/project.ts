import type { Component, ComponentType, Image, Link, PageCard, PublicPage, PublicSite, SiteLocale, TourFacts } from '../../../../packages/contracts/content.ts'
import { componentTypes } from '../../../../packages/contracts/content.ts'
import { richText, safeUrl } from './richText.ts'

/**
 * Proyección del contenido del CMS al contrato público. Función pura: recibe documentos
 * ya leídos (con sus relaciones) y devuelve solo los campos del contrato. Nada que no
 * esté aquí sale del CMS.
 */
type Doc = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- documentos de Payload sin tipar

const str = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined
const num = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined
const list = <T>(value: unknown): T[] => Array.isArray(value) ? value as T[] : []

export function image(media: unknown, size: 'card' | 'large' = 'large'): Image | undefined {
  if (!media || typeof media !== 'object') return undefined
  const doc = media as Doc
  const sized = doc.sizes?.[size]?.url ? doc.sizes[size] : doc
  return sized.url ? { url: sized.url, alt: doc.alt ?? '', width: sized.width ?? 0, height: sized.height ?? 0 } : undefined
}
const images = (value: unknown, size: 'card' | 'large' = 'large') => list(value).flatMap(item => image(item, size) ?? [])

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
export function card(page: Doc): PageCard {
  const tourFacts = list<Doc>(page.components).find(block => block.blockType === 'tour-facts' && !block.hidden)
  return { title: page.title, path: page.path, excerpt: str(page.excerpt), image: image(page.image, 'card'),
    publishedAt: str(page.publishedAt), category: str(page.category?.title), facts: tourFacts ? facts(tourFacts) : undefined }
}

const projectors: { [T in ComponentType]: (block: Doc, draft: boolean) => Omit<Extract<Component, { type: T }>, 'type' | 'id'> | null } = {
  hero: block => str(block.heading) ? { heading: block.heading, text: str(block.text), image: image(block.image), buttons: list(block.buttons).flatMap(item => link(item) ?? []) } : null,
  'rich-text': block => { const body = richText(block.body); return body.length ? { heading: str(block.heading), body } : null },
  stats: block => { const items = list<Doc>(block.items).filter(item => str(item.value) && str(item.label)).map(item => ({ value: item.value, label: item.label, text: str(item.text) })); return items.length ? { heading: str(block.heading), items } : null },
  logos: block => { const items = list<Doc>(block.items).filter(item => str(item.name)).map(item => ({ name: item.name, image: image(item.image, 'card') })); return items.length ? { heading: str(block.heading), items } : null },
  features: block => { const items = list<Doc>(block.items).filter(item => str(item.title)).map(item => ({ title: item.title, text: str(item.text), image: image(item.image, 'card'), link: link(item.link) })); return items.length ? { heading: str(block.heading), text: str(block.text), items } : null },
  'page-cards': (block, draft) => {
    const items = list<Doc>(block.pages).filter(page => page && typeof page === 'object' && page.path && (draft || page._status === 'published')).map(card)
    return items.length ? { heading: str(block.heading), text: str(block.text), style: block.style === 'posts' ? 'posts' : 'tours', items, more: link(block.more) } : null
  },
  cta: block => str(block.heading) ? { heading: block.heading, text: str(block.text), button: link(block.button), image: image(block.image) } : null,
  'tour-facts': block => { const value = facts(block); return value.days || value.priceFrom || value.route ? value : null },
  list: block => { const items = lines(block.items); return items.length ? { heading: str(block.heading), items } : null },
  itinerary: block => {
    const days = list<Doc>(block.days).filter(day => str(day.title)).map(day => ({ title: day.title, description: str(day.description), meals: str(day.meals),
      accommodation: str(day.accommodation), altitude: str(day.altitude), images: images(day.images, 'card') }))
    return days.length ? { heading: str(block.heading), days } : null
  },
  includes: block => { const included = lines(block.included), excluded = lines(block.excluded); return included.length || excluded.length ? { heading: str(block.heading), included, excluded } : null },
  gallery: block => { const value = images(block.images); return value.length ? { heading: str(block.heading), images: value } : null },
  faq: block => { const items = list<Doc>(block.items).filter(item => str(item.question) && str(item.answer)).map(item => ({ question: item.question, answer: item.answer })); return items.length ? { heading: str(block.heading), items } : null },
  image: block => image(block.image) ? { image: image(block.image), caption: str(block.caption) } : null,
  contact: block => ({ heading: str(block.heading), text: str(block.text), advisorName: str(block.advisorName), advisorRole: str(block.advisorRole), advisorImage: image(block.advisorImage, 'card') }),
}

/** Componentes visibles y con contenido, en el orden recibido (el de la plantilla). */
export function components(blocks: unknown, draft = false): Component[] {
  return list<Doc>(blocks).flatMap((block, index): Component[] => {
    if (block.hidden || !(componentTypes as readonly string[]).includes(block.blockType)) return []
    const type = block.blockType as ComponentType
    const body = projectors[type](block, draft)
    return body ? [{ type, id: String(block.id ?? block.slotId ?? index), ...body } as Component] : []
  })
}

export function page(doc: Doc, draft = false): PublicPage {
  const category = doc.category && typeof doc.category === 'object' ? { title: doc.category.title, path: doc.category.path } : undefined
  return {
    id: doc.id, title: doc.title, path: doc.path, template: str(doc.template?.key) ?? null,
    excerpt: str(doc.excerpt), image: image(doc.image), category, publishedAt: str(doc.publishedAt),
    seo: { title: str(doc.seo?.title) ?? doc.title, description: str(doc.seo?.description) ?? str(doc.excerpt), noindex: Boolean(doc.seo?.noindex) },
    components: components(doc.components, draft),
  }
}

/** Sin página propia, una categoría se muestra como el listado de sus páginas publicadas. */
export function categoryPage(category: Doc, pages: Doc[]): PublicPage {
  return {
    id: 0, title: category.title, path: category.path, template: 'category', excerpt: str(category.description),
    seo: { title: category.title, description: str(category.description), noindex: false },
    components: pages.length ? [{ type: 'page-cards', id: 'category', style: pages.some(item => card(item).facts) ? 'tours' : 'posts', items: pages.map(card) }] : [],
  }
}

export function site(doc: Doc): PublicSite {
  const links = (value: unknown) => list(value).flatMap(item => link(item) ?? [])
  return {
    siteId: doc.siteId, name: doc.name, locale: doc.locale as SiteLocale, tagline: str(doc.tagline), logo: image(doc.logo, 'card'),
    menu: list<Doc>(doc.menu).flatMap(item => { const main = link(item); return main ? [{ ...main, children: links(item.children) }] : [] }),
    footer: { about: str(doc.footerAbout), legal: str(doc.footerLegal),
      columns: list<Doc>(doc.footerColumns).filter(column => str(column.title)).map(column => ({ title: column.title, links: links(column.links) })) },
    contact: { email: str(doc.email), phone: str(doc.phone), whatsapp: str(doc.whatsapp), address: str(doc.address) },
    social: list<Doc>(doc.social).filter(item => str(item.network) && safeUrl(item.url)).map(item => ({ network: item.network, url: item.url })),
  }
}
