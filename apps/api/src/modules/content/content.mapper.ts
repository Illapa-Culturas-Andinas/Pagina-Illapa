import type {
  Component,
  ComponentOf,
  ComponentType,
  Image as CmsImage,
  PageSummary as CmsSummary,
  PublicCategory,
  PublicDocument,
  PublicSite,
  TourFacts,
} from '@platform/contracts/content'
import type { Integration } from '@platform/contracts/client'
import type { Category, Page, PageSummary, Site, Tour, TourSummary } from './content.contract.js'
import { plainText } from './content.text.js'

/**
 * Del contrato entre el CMS y la web al de otros sistemas: direcciones siempre completas, y los datos que
 * faltan como `null` y no ausentes. Es una lista cerrada de campos: lo que no está aquí no sale.
 */
type Image = Integration['Image']
type Section = Integration['Section']

/** `/ruta` colgada de una dirección; una dirección completa se queda como está. */
const under = (base: string, url: string) => (url.startsWith('/') ? base + url : url)
/** La dirección del sitio, sacada de la de una de sus páginas. */
const siteOf = ({ url, path }: { url: string; path: string }) => url.slice(0, url.length - path.length)

const imageFrom = (cms: string) => (image: CmsImage) => ({
  url: under(cms, image.url),
  alt: image.alt,
  title: image.title ?? null,
  width: image.width,
  height: image.height,
  variants: (image.variants ?? []).map(({ url, width }) => ({ url: under(cms, url), width })),
})
const optional = <In, Out>(value: In | undefined, map: (value: In) => Out) => (value === undefined ? null : map(value))

const sectionFrom =
  (site: string) =>
  ({ title, path }: { title: string; path: string }): Section => ({ title, path, url: site + path })

export const site = (doc: PublicSite): Site => ({
  siteId: doc.siteId,
  name: doc.name,
  language: doc.locale,
  url: doc.markets.find(({ siteId }) => siteId === doc.siteId)?.url ?? '',
  tagline: doc.tagline ?? null,
  contact: {
    email: doc.contact.email ?? null,
    phone: doc.contact.phone ?? null,
    whatsapp: doc.contact.whatsapp ?? null,
    address: doc.contact.address ?? null,
  },
  social: doc.social,
  legalName: doc.legalName ?? null,
  taxId: doc.taxId ?? null,
})

export const category = (doc: PublicCategory, cms: string): Category => ({
  id: doc.id,
  siteId: doc.siteId,
  title: doc.title,
  path: doc.path,
  url: doc.url,
  parentId: doc.parentId,
  description: doc.description ?? null,
  image: optional(doc.image, imageFrom(cms)),
})

/** Lo que comparten un tour y una página, vengan de una lista o de su ficha. */
type Common = Omit<CmsSummary, 'template' | 'facts'>
const common = (doc: Common, cms: string) => ({
  id: doc.id,
  siteId: doc.siteId,
  title: doc.title,
  path: doc.path,
  url: doc.url,
  summary: doc.excerpt ?? null,
  image: optional(doc.image, imageFrom(cms)) as Image | null,
  category: optional(doc.category, sectionFrom(siteOf(doc))),
  topics: doc.topics.map(sectionFrom(siteOf(doc))),
  publishedAt: doc.publishedAt ?? null,
  updatedAt: doc.updatedAt ?? null,
})

const facts = (tour?: TourFacts) => ({
  days: tour?.days ?? null,
  nights: tour?.nights ?? null,
  priceFrom: tour?.priceFrom ?? null,
  currency: tour?.currency ?? null,
  groupSize: tour?.groupSize ?? null,
  maxAltitude: tour?.maxAltitude ?? null,
  difficulty: tour?.difficulty ?? null,
  route: tour?.route ?? null,
})

export const tourSummary = (doc: CmsSummary, cms: string): TourSummary => ({ ...common(doc, cms), ...facts(doc.facts) })

export const pageSummary = (doc: CmsSummary, cms: string): PageSummary => ({ ...common(doc, cms), type: doc.template })

const translations = ({ page }: PublicDocument) => page.alternates.map(({ locale, url }) => ({ language: locale, url }))

export function tour(doc: PublicDocument, cms: string): Tour {
  const all = <T extends ComponentType>(type: T) =>
    doc.page.components.filter((component): component is ComponentOf<T> => component.type === type)
  const image = imageFrom(cms)
  const texts = all('rich-text').map(({ body }) => plainText(body))
  return {
    ...common({ ...doc.page, siteId: doc.siteId }, cms),
    ...facts(all('tour-facts')[0]),
    description: texts.filter(Boolean).join('\n\n') || null,
    itinerary: all('itinerary')
      .flatMap(({ days }) => days)
      .map((day, index) => ({
        day: index + 1,
        title: day.title,
        summary: day.summary ?? null,
        description: day.description ?? null,
        meals: day.meals ?? null,
        accommodation: day.accommodation ?? null,
        altitude: day.altitude ?? null,
        images: day.images.map(image),
      })),
    included: all('includes').flatMap(({ included }) => included),
    excluded: all('includes').flatMap(({ excluded }) => excluded),
    prices: all('pricing').flatMap(({ currency, rows }) =>
      rows.map(({ label, price, note }) => ({ label, price, currency, note: note ?? null })),
    ),
    faq: all('faq').flatMap(({ items }) => items),
    images: all('gallery').flatMap(({ images }) => images.map(image)),
    translations: translations(doc),
  }
}

export function page(doc: PublicDocument, cms: string): Page {
  const { template, seo, author, reviewedAt, components } = doc.page
  return {
    ...common({ ...doc.page, siteId: doc.siteId }, cms),
    type: template,
    seo: { title: seo.title, description: seo.description ?? null },
    author: optional(author, ({ name, role }) => ({ name, role: role ?? null })),
    reviewedAt: reviewedAt ?? null,
    translations: translations(doc),
    components: components.map(component => absolute(component, siteOf(doc.page), cms) as Component),
  }
}

/** Completa cada `url` de un componente: la de una imagen (lleva su ancho) es del CMS y la de un enlace, del sitio. */
function absolute(value: unknown, site: string, cms: string): unknown {
  if (Array.isArray(value)) return value.map(item => absolute(item, site, cms))
  if (!value || typeof value !== 'object') return value
  const base = 'width' in value ? cms : site
  return Object.fromEntries(
    Object.entries(value).map(([name, inner]) => [
      name,
      name === 'url' && typeof inner === 'string' ? under(base, inner) : absolute(inner, site, cms),
    ]),
  )
}
