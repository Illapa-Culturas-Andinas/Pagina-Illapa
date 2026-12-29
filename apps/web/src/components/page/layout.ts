import type { Component, ComponentType, PublicPage, TourFacts } from '@platform/contracts/content'

/**
 * Maquetación de una página según su plantilla. El CMS entrega los componentes en orden; la
 * web decide dónde va cada uno: a todo el ancho, en la columna de contenido o en la barra lateral.
 * Funciones puras, sin React.
 */
export type PageLayout = {
  /** Arriba, a todo el ancho: la portada y, en un tour, su barra de datos. */
  top: Component[]
  /** Columna de contenido. Vacía en las páginas sin barra lateral. */
  main: Component[]
  /** Barra lateral: el contacto. */
  aside: Component[]
  /** Debajo, a todo el ancho: tarjetas relacionadas, testimonios, logotipos… */
  bottom: Component[]
}

/**
 * Tipo de maquetación de una plantilla. Las plantillas las crea el equipo en el CMS; la web
 * solo distingue seis formas de página:
 *   home     portada del sitio, todo a lo ancho
 *   tour     ficha de venta (un tour o una campaña con fecha fija): contenido en columna y contacto lateral
 *   listing  listado o página pilar (una categoría, un destino, una experiencia, una selección de tours, las campañas): todo a lo ancho
 *   journal  listado del blog: artículos en una columna y, al lado, tours, destinos y contacto
 *   article  cualquier otra plantilla (guía, atractivo, cultura, festividad…): lectura con barra lateral
 *   free     página sin plantilla
 */
export type PageKind = 'home' | 'tour' | 'listing' | 'journal' | 'article' | 'free'
// `claims` (libro de reclamaciones) va a lo ancho: su formulario lo pone la propia página.
const kinds: Record<string, PageKind> = {
  home: 'home',
  tour: 'tour',
  campaign: 'tour',
  category: 'listing',
  destination: 'listing',
  experience: 'listing',
  'tour-hub': 'listing',
  campaigns: 'listing',
  claims: 'listing',
}
/** Las secciones de artículos (guía de viaje y viaje responsable) son categorías del CMS: las distingue su dirección en cada mercado. */
const articleRoots = [
  '/travel-guide/',
  '/guia-de-viaje/',
  '/guia-de-viagem/',
  '/responsible-travel/',
  '/viaje-responsable/',
  '/viagem-responsavel/',
  '/blog/',
]
export const hasArticles = (path: string) => articleRoots.some(root => path.startsWith(root))

export function kindOf(template: string | null, path = ''): PageKind {
  if (template === 'category' && hasArticles(path)) return 'journal'
  return template ? (kinds[template] ?? 'article') : 'free'
}

/** Formas de página con columna de contenido y barra lateral. */
const withSidebar: PageKind[] = ['tour', 'article']
const leading: ComponentType[] = ['hero', 'tour-facts']
const fullWidth: ComponentType[] = [
  'page-cards',
  'testimonials',
  'reviews',
  'logos',
  'cta',
  'features',
  'stats',
  'team',
  'campaigns',
]

export function layoutOf(page: Pick<PublicPage, 'template' | 'components'>): PageLayout {
  const { components } = page
  if (!withSidebar.includes(kindOf(page.template))) return { top: components, main: [], aside: [], bottom: [] }

  const firstBody = components.findIndex(component => !leading.includes(component.type))
  const split = firstBody < 0 ? components.length : firstBody
  const top = components.slice(0, split)
  const rest = components.slice(split)
  const contact = rest.find(component => component.type === 'contact')
  // Lo que es de ancho completo solo baja si va al final: en medio del contenido se queda en la columna.
  let tail = rest.length
  while (tail > 0 && (fullWidth.includes(rest[tail - 1].type) || rest[tail - 1] === contact)) tail--
  return {
    top,
    main: rest.slice(0, tail).filter(component => component !== contact),
    aside: contact ? [contact] : [],
    bottom: rest.slice(tail).filter(component => component !== contact),
  }
}

/** El listado automático de una categoría de tours lleva buscador y filtros. */
export const filterable = (page: Pick<PublicPage, 'template' | 'components'>) =>
  page.template === 'category' &&
  page.components.some(component => component.type === 'page-cards' && component.style === 'tours')

/** Datos del tour de la página, si los tiene. */
export function factsOf(components: Component[]): TourFacts | undefined {
  const facts = components.find(component => component.type === 'tour-facts')
  return facts?.type === 'tour-facts' ? facts : undefined
}

/** Fecha de una campaña: el concepto de su único precio. */
export function departureOf(page: Pick<PublicPage, 'template' | 'components'>): string | undefined {
  const prices = page.components.find(component => component.type === 'pricing')
  return page.template === 'campaign' && prices?.type === 'pricing' && prices.rows.length === 1
    ? prices.rows[0].label
    : undefined
}

/** Resumen de un tour: el `id` del primer texto de su columna de contenido. */
export function overviewOf(page: Pick<PublicPage, 'template' | 'components'>): string | undefined {
  if (kindOf(page.template) !== 'tour') return undefined
  return layoutOf(page).main.find(component => component.type === 'rich-text')?.id
}

/** Ancla de cada sección de la columna de contenido, para el índice de un tour. */
const anchors: Partial<Record<ComponentType, 'details' | 'itinerary' | 'included' | 'prices' | 'faq'>> = {
  'rich-text': 'details',
  itinerary: 'itinerary',
  includes: 'included',
  pricing: 'prices',
  faq: 'faq',
}

export function anchorsOf(components: Component[]) {
  return [...new Set(components.flatMap(component => anchors[component.type] ?? []))]
}
