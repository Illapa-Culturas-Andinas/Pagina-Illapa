/**
 * Contrato de lectura pública entre el CMS y el frontend.
 *
 * Es código puro (sin Payload, React ni red): el CMS proyecta su contenido a estos
 * tipos y la web solo conoce estos tipos. Añadir un componente empieza aquí.
 */

export const siteLocales = ['en', 'es', 'pt'] as const
export type SiteLocale = (typeof siteLocales)[number]

/** Catálogo global de componentes: el mismo en todos los sitios y mercados. */
export const componentTypes = [
  'hero',
  'rich-text',
  'stats',
  'logos',
  'features',
  'page-cards',
  'cta',
  'tour-facts',
  'list',
  'itinerary',
  'includes',
  'gallery',
  'faq',
  'image',
  'contact',
  'testimonials',
  'pricing',
  'map',
  'video',
  'table',
  'data-list',
  'team',
  'campaigns',
  'reviews',
] as const
export type ComponentType = (typeof componentTypes)[number]

/** Iconos que el editor puede elegir; la web dibuja cada uno. */
export const iconNames = [
  'travelers',
  'route',
  'shield',
  'calendar',
  'hiker',
  'bus',
  'bed',
  'meals',
  'ticket',
  'guide',
  'mountain',
  'star',
  'clock',
  'pin',
  'leaf',
  'heart',
] as const
export type IconName = (typeof iconNames)[number]

export type Image = {
  url: string
  alt: string
  title?: string
  width: number
  height: number
  /** La misma imagen en varios anchos, de menor a mayor, para que cada pantalla baje la suya. */
  variants?: { url: string; width: number }[]
  /** Punto de interés, en porcentaje, si no es el centro: lo que la web no debe tapar al encuadrar. */
  focus?: { x: number; y: number }
  /** Lo que se muestra en pantallas chicas, donde el hueco tiene otra forma: otro recorte u otra foto. */
  small?: Pick<Image, 'url' | 'width' | 'height' | 'variants'>
}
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
  days?: number
  nights?: number
  priceFrom?: number
  currency: string
  groupSize?: string
  maxAltitude?: string
  difficulty?: string
  route?: string
}

/** Tarjeta de otra página del mismo sitio (un tour, un artículo…). */
export type PageCard = {
  title: string
  path: string
  excerpt?: string
  image?: Image
  publishedAt?: string
  category?: string
  facts?: TourFacts
}

/** Campaña comercial: un paquete con salida fija, precio y disponibilidad. */
export type Campaign = {
  name: string
  image?: Image
  /** Etiqueta comercial: «Oferta», «Últimos cupos»… */
  badge?: string
  destinations?: string
  days?: number
  nights?: number
  /** Fecha de salida en formato ISO (AAAA-MM-DD). */
  departure?: string
  price?: number
  currency: string
  included: string[]
  /** Modalidad: grupal, privado… */
  modality?: string
  /** Disponibilidad: «Quedan 6 cupos»… */
  availability?: string
  /** Valoración de 1 a 5, con un decimal. */
  rating?: number
  primary?: Link
  secondary?: Link
}

/** Título de sección en dos líneas: una entradilla ligera y el título destacado. */
export type Titled = { kicker?: string; heading?: string }

export type ItineraryDay = {
  title: string
  summary?: string
  description?: string
  meals?: string
  accommodation?: string
  altitude?: string
  images: Image[]
}

type Base<T extends ComponentType, Body> = { type: T; id: string } & Body

export type Component =
  | Base<'hero', { heading: string; text?: string; image?: Image; buttons: Link[] }>
  | Base<'rich-text', Titled & { body: RichTextNode[] }>
  | Base<'stats', Titled & { items: { value: string; label: string; text?: string; icon?: IconName }[] }>
  | Base<'logos', Titled & { items: { name: string; image?: Image }[] }>
  | Base<'team', Titled & { items: { name: string; role?: string; image?: Image }[] }>
  | Base<'campaigns', Titled & { text?: string; items: Campaign[] }>
  | Base<
      'features',
      Titled & {
        text?: string
        style: 'overlay' | 'cards'
        items: { title: string; text?: string; image?: Image; link?: Link }[]
      }
    >
  | Base<
      'page-cards',
      Titled & {
        text?: string
        style: 'tours' | 'posts'
        layout: 'grid' | 'carousel'
        badge?: string
        items: PageCard[]
        more?: Link
      }
    >
  | Base<'cta', { heading: string; text?: string; button?: Link; image?: Image }>
  | Base<'tour-facts', TourFacts>
  | Base<'list', Titled & { items: string[] }>
  | Base<'itinerary', Titled & { days: ItineraryDay[] }>
  | Base<'includes', Titled & { text?: string; included: string[]; excluded: string[] }>
  | Base<'gallery', Titled & { images: Image[] }>
  | Base<'faq', Titled & { items: { question: string; answer: string }[] }>
  | Base<'image', { image?: Image; caption?: string }>
  | Base<'contact', Titled & { text?: string; advisorName?: string; advisorRole?: string; advisorImage?: Image }>
  | Base<
      'testimonials',
      Titled & {
        text?: string
        items: { quote: string; author: string; origin?: string; rating?: number; image?: Image }[]
      }
    >
  | Base<
      'pricing',
      Titled & {
        text?: string
        currency: string
        rows: { label: string; price: number; note?: string }[]
        button?: Link
      }
    >
  | Base<'map', Titled & { text?: string; latitude: number; longitude: number; zoom: number; label?: string }>
  | Base<'reviews', Titled & { text?: string; source: 'google' | 'tripadvisor'; place: string; count: number }>
  | Base<'video', Titled & { provider: 'youtube' | 'vimeo'; videoId: string; title: string }>
  | Base<'table', Titled & { caption?: string; columns: string[]; rows: string[][] }>
  | Base<'data-list', Titled & { items: { label: string; value: string }[] }>

export type ComponentOf<T extends ComponentType> = Extract<Component, { type: T }>
/** Datos de un componente sin su tipo ni su identificador: lo que produce cada proyección del CMS. */
export type ComponentBody<T extends ComponentType> = Omit<ComponentOf<T>, 'type' | 'id'>

/** Entrada del menú. Con imagen o texto, su submenú se muestra como panel destacado. */
export type MenuItem = Link & { children: Link[]; image?: Image; text?: string }

export type PublicSite = {
  siteId: string
  name: string
  locale: SiteLocale
  tagline?: string
  logo?: Image
  menu: MenuItem[]
  /** Enlaces secundarios de la cabecera (sobre el menú principal). */
  secondaryMenu: Link[]
  /** Botón destacado de la cabecera. */
  headerButton?: Link
  footer: { about?: string; columns: { title: string; links: Link[] }[]; legal?: string }
  contact: { email?: string; phone?: string; whatsapp?: string; address?: string }
  social: { network: string; url: string }[]
  /** Razón social o nombre de marca para el pie y los datos estructurados. */
  legalName?: string
  /** Número de contribuyente (RUC): encabeza el libro de reclamaciones. */
  taxId?: string
  /** Herramientas de medición. Sin ninguna, la web no carga nada de terceros ni pide permiso. */
  measurement?: {
    /** Contenedor de Google Tag Manager (`GTM-…`). */
    tagManager?: string
    /** Etiqueta de Google Analytics (`G-…`). */
    analytics?: string
    /** Proyecto de Microsoft Clarity. */
    clarity?: string
  }
  /** Todos los mercados de la plataforma (este incluido), cada uno con su dirección pública. */
  markets: { siteId: string; locale: SiteLocale; name: string; url: string }[]
}

export type PublicPage = {
  id: number
  title: string
  path: string
  /** Clave de la plantilla (`home`, `tour`, `blog`…): la web la usa solo para la maquetación de la página. */
  template: string | null
  excerpt?: string
  image?: Image
  category?: { title: string; path: string }
  publishedAt?: string
  /** `ownTitle`: el editor escribió el título para buscadores y se usa tal cual, sin añadirle la marca. */
  seo: { title: string; ownTitle: boolean; description?: string; noindex: boolean }
  /** Quién firma el contenido y cuándo se revisó: se muestra y se declara a los buscadores. */
  author?: { name: string; role?: string }
  reviewedAt?: string
  updatedAt?: string
  /** Otras secciones del sitio con las que se relaciona la página (destinos, tipos…). */
  topics: { title: string; path: string }[]
  /** En un listado con más de una página de resultados. La dirección de la página N lleva `?page=N`. */
  pagination?: { page: number; totalPages: number }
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
export type PublicPaths = {
  siteId: string
  url: string
  locale: SiteLocale
  paths: { path: string; updatedAt: string }[]
}

/** Consulta que la web envía a la API (packages/contracts/inquiry-v1.openapi.json). */
export type Inquiry = {
  siteId: string
  name: string
  email: string
  message: string
  website: ''
  source?: InquirySource
}
/** Página desde la que se escribió la consulta, para saber de qué tour viene. */
export type InquirySource = { path: string; title: string; tour: boolean }

/** Hoja del libro de reclamaciones, tal como la envía el formulario (claim-v1.openapi.json). */
export type Claim = {
  siteId: string
  language: SiteLocale
  firstName: string
  lastName: string
  documentType: 'dni' | 'ce' | 'passport'
  documentNumber: string
  email: string
  phone: string
  address: string
  guardian?: string
  /** claim = reclamo (sobre el producto o servicio); complaint = queja (sobre la atención). */
  kind: 'claim' | 'complaint'
  goodType: 'product' | 'service'
  service: string
  amount?: string
  tripDate?: string
  detail: string
  request: string
  accepted: true
  website: ''
}
/** Una hoja ya registrada, con su número correlativo. */
export type ClaimRecord = {
  id: string
  number: string
  createdAt: string
  claim: Omit<Claim, 'accepted' | 'website'>
  response?: string
  respondedAt?: string
  mail: 'pending' | 'sent' | 'failed'
}

export const publicPaths = {
  site: '/api/public/site',
  page: '/api/public/page',
  preview: '/api/public/preview',
  paths: '/api/public/paths',
  pages: '/api/public/pages',
  document: '/api/public/document',
  categories: '/api/public/categories',
} as const

/** Una página en un listado por filtros: lo que hace falta para elegirla, sin sus componentes. */
export type PageSummary = Omit<PageCard, 'category'> & {
  id: number
  siteId: string
  url: string
  template: string | null
  category?: { title: string; path: string }
  topics: { title: string; path: string }[]
  updatedAt?: string
}

/** Listado por filtros, en orden de identificador: `next` es el último, y con él se pide la tanda siguiente. */
export type PageList = { items: PageSummary[]; next: number | null; more: boolean }

/** Una página publicada, con el sitio al que pertenece. */
export type PublicDocument = { siteId: string; page: PublicPage }

/** Una categoría de un sitio: destino, experiencia, tipo de tour… */
export type PublicCategory = {
  id: number
  siteId: string
  title: string
  path: string
  url: string
  parentId: number | null
  description?: string
  image?: Image
}
export type PublicCategories = { items: PublicCategory[] }
