/**
 * Contrato de lectura pública entre el CMS y el frontend.
 *
 * Es código puro (sin Payload, React ni red): el CMS proyecta su contenido a estos
 * tipos y la web solo conoce estos tipos. Añadir un componente empieza aquí.
 */

export const siteLocales = ['en', 'es', 'pt'] as const
export type SiteLocale = typeof siteLocales[number]

/** Catálogo global de componentes: el mismo en todos los sitios y mercados. */
export const componentTypes = [
  'hero', 'rich-text', 'stats', 'logos', 'features', 'page-cards', 'cta', 'tour-facts',
  'list', 'itinerary', 'includes', 'gallery', 'faq', 'image', 'contact',
  'testimonials', 'pricing', 'map', 'video', 'table', 'data-list',
] as const
export type ComponentType = typeof componentTypes[number]

export type Image = { url: string; alt: string; width: number; height: number }
export type Link = { label: string; url: string }

/** Texto enriquecido ya reducido a nodos seguros; la web nunca recibe HTML. */
export type RichTextNode =
  | { type: 'paragraph' | 'quote'; children: RichTextInline[] }
  | { type: 'heading'; level: 2 | 3 | 4; children: RichTextInline[] }
  | { type: 'list'; ordered: boolean; items: RichTextInline[][] }
export type RichTextInline =
  | { type: 'text'; text: string; bold?: boolean; italic?: boolean }
  | { type: 'link'; url: string; newTab: boolean; children: RichTextInline[] }
  | { type: 'break' }

export type TourFacts = {
  days?: number; nights?: number; priceFrom?: number; currency: string
  groupSize?: string; maxAltitude?: string; difficulty?: string; route?: string
}

/** Tarjeta de otra página del mismo sitio (un tour, un artículo…). */
export type PageCard = {
  title: string; path: string; excerpt?: string; image?: Image
  publishedAt?: string; category?: string; facts?: TourFacts
}

type Base<T extends ComponentType, Body> = { type: T; id: string } & Body

export type Component =
  | Base<'hero', { heading: string; text?: string; image?: Image; buttons: Link[] }>
  | Base<'rich-text', { heading?: string; body: RichTextNode[] }>
  | Base<'stats', { heading?: string; items: { value: string; label: string; text?: string }[] }>
  | Base<'logos', { heading?: string; items: { name: string; image?: Image }[] }>
  | Base<'features', { heading?: string; text?: string; items: { title: string; text?: string; image?: Image; link?: Link }[] }>
  | Base<'page-cards', { heading?: string; text?: string; style: 'tours' | 'posts'; items: PageCard[]; more?: Link }>
  | Base<'cta', { heading: string; text?: string; button?: Link; image?: Image }>
  | Base<'tour-facts', TourFacts>
  | Base<'list', { heading?: string; items: string[] }>
  | Base<'itinerary', { heading?: string; days: { title: string; description?: string; meals?: string; accommodation?: string; altitude?: string; images: Image[] }[] }>
  | Base<'includes', { heading?: string; included: string[]; excluded: string[] }>
  | Base<'gallery', { heading?: string; images: Image[] }>
  | Base<'faq', { heading?: string; items: { question: string; answer: string }[] }>
  | Base<'image', { image?: Image; caption?: string }>
  | Base<'contact', { heading?: string; text?: string; advisorName?: string; advisorRole?: string; advisorImage?: Image }>
  | Base<'testimonials', { heading?: string; items: { quote: string; author: string; origin?: string; rating?: number; image?: Image }[] }>
  | Base<'pricing', { heading?: string; text?: string; currency: string; rows: { label: string; price: number; note?: string }[]; button?: Link }>
  | Base<'map', { heading?: string; text?: string; latitude: number; longitude: number; zoom: number; label?: string }>
  | Base<'video', { heading?: string; provider: 'youtube' | 'vimeo'; videoId: string; title: string }>
  | Base<'table', { heading?: string; caption?: string; columns: string[]; rows: string[][] }>
  | Base<'data-list', { heading?: string; items: { label: string; value: string }[] }>

export type ComponentOf<T extends ComponentType> = Extract<Component, { type: T }>

/** Entrada del menú. Con imagen o texto, su submenú se muestra como panel destacado. */
export type MenuItem = Link & { children: Link[]; image?: Image; text?: string }

export type PublicSite = {
  siteId: string
  name: string
  locale: SiteLocale
  tagline?: string
  logo?: Image
  menu: MenuItem[]
  footer: { about?: string; columns: { title: string; links: Link[] }[]; legal?: string }
  contact: { email?: string; phone?: string; whatsapp?: string; address?: string }
  social: { network: string; url: string }[]
  /** Razón social o nombre de marca para el pie y los datos estructurados. */
  legalName?: string
  /** Todos los mercados de la plataforma (este incluido), cada uno con su dirección pública. */
  markets: { siteId: string; locale: SiteLocale; name: string; url: string }[]
}

export type PublicPage = {
  id: number
  title: string
  path: string
  /** Clave de la plantilla (`home`, `tour`, `blog`…): la web la usa solo para el estilo de página. */
  template: string | null
  excerpt?: string
  image?: Image
  category?: { title: string; path: string }
  publishedAt?: string
  seo: { title: string; description?: string; noindex: boolean }
  /** Dirección pública completa de la página (canónica). */
  url: string
  /** La misma página en los otros sitios, para hreflang y el cambio de idioma. */
  alternates: { locale: SiteLocale; url: string }[]
  components: Component[]
}

/** Respuesta de la vista previa: la misma página, proyectada desde el borrador guardado. */
export type PreviewPage = { siteId: string; draft: boolean; page: PublicPage }

/** Respuesta 404 de una página: si la ruta cambió, a dónde redirigir. */
export type PageNotFound = { error: 'not_found'; redirect?: string }

/** Rutas publicadas de un sitio, para el sitemap. */
export type PublicPaths = { siteId: string; url: string; locale: SiteLocale; paths: { path: string; updatedAt: string }[] }

/** Consulta que la web envía a la API (packages/contracts/inquiry-v1.openapi.json). */
export type Inquiry = { siteId: string; name: string; email: string; message: string; website: '' }

export const publicPaths = {
  site: '/api/public/site',
  page: '/api/public/page',
  preview: '/api/public/preview',
  paths: '/api/public/paths',
} as const
