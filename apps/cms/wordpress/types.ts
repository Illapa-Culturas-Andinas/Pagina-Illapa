import type { IconName, Link, SiteLocale } from '@platform/contracts/content'

/** Una publicación de WordPress tal como la guarda la copia (`snapshot.ts`). */
export type Entry = {
  id: number
  type: string
  locale: SiteLocale
  /** Dirección pública en WordPress. */
  url: string
  title: string
  /** HTML del editor. Vacío en las páginas hechas con el constructor visual. */
  html: string
  publishedAt: string
  /** Imagen destacada. */
  image?: { url: string; alt: string }
  /** La misma publicación en cada idioma: idioma → identificador. */
  translations: Partial<Record<SiteLocale, number>>
  /** Lo que la página declara a los buscadores; falta si la dirección no abría al hacer la copia. */
  seo?: { title: string; description?: string; noindex: boolean }
}

/** Listado de WordPress (blog, atractivos…). Se guarda su título visible: el de los buscadores es «cusco Archive». */
export type Section = { url: string; heading?: string; description?: string }

export type Snapshot = {
  origin: string
  takenAt: string
  entries: Entry[]
  sections: Section[]
  /** Redirecciones del sitio anterior: dirección antigua → destino, sin resolver. */
  redirects: { from: string; to: string }[]
}

/** Imagen o archivo de WordPress, todavía sin subir. */
export type SourceImage = { url: string; alt: string }

/** Bloque ya convertido. Las imágenes se nombran por su dirección; `import.ts` las cambia por su archivo. */
export type Block =
  | { blockType: 'rich-text'; kicker?: string; heading?: string; body: LexicalNode[] }
  | { blockType: 'image'; image: SourceImage; caption?: string }
  | { blockType: 'gallery'; heading?: string; images: SourceImage[] }
  | { blockType: 'table'; columns: string[]; rows: string[][] }
  | { blockType: 'video'; url: string; title?: string }
  | { blockType: 'map'; latitude: number; longitude: number; zoom: number }
  | { blockType: 'hero'; heading: string; text?: string; image?: SourceImage; buttons?: Link[] }
  | { blockType: 'stats'; items: { value: string; label: string; text?: string; icon?: IconName }[] }
  | { blockType: 'logos'; heading?: string; items: { name: string; image: SourceImage }[] }
  | { blockType: 'cta'; heading: string; text?: string; button?: Link; image?: SourceImage }
  | {
      blockType: 'features'
      style: 'overlay' | 'cards'
      kicker?: string
      heading?: string
      text?: string
      items: { title: string; text?: string; image?: SourceImage; link?: Link }[]
    }
  | {
      blockType: 'tour-facts'
      days?: number
      nights?: number
      priceFrom?: number
      currency: string
      groupSize?: string
      maxAltitude?: string
      difficulty?: string
      route?: string
    }
  | { blockType: 'list'; heading?: string; items: Line[] }
  | { blockType: 'itinerary'; days: ItineraryDay[] }
  | { blockType: 'includes'; text?: string; included: Line[]; excluded: Line[] }
  | {
      blockType: 'pricing'
      currency: string
      rows: { label: string; price: number; note?: string }[]
      button: { label: string; url: string }
    }
  | { blockType: 'faq'; heading: string; items: { question: string; answer: string }[] }
  | { blockType: 'contact'; advisorName?: string; advisorRole?: string; advisorImage?: SourceImage }
  | ({
      blockType: 'page-cards'
      kicker?: string
      heading?: string
      text?: string
      badge?: string
      more?: Link
      style: 'tours' | 'posts'
      layout: 'grid' | 'carousel'
    } & CardSource)

/** Qué páginas enlazan las tarjetas. `category` y `pages` son rutas: `import.ts` las cambia por su documento. */
export type CardSource =
  | { source: 'auto'; autoFrom: 'related'; autoLimit: number }
  | { source: 'auto'; autoFrom: 'category'; category: string; autoLimit: number }
  | { source: 'manual'; pages: string[] }

export type Line = { text: string }
export type ItineraryDay = {
  title: string
  summary?: string
  description?: string
  meals?: string
  accommodation?: string
  altitude?: string
  images: SourceImage[]
}

export type LexicalNode = { type: string; children?: LexicalNode[]; [field: string]: unknown }

/** Lo que no se pudo trasladar igual y alguien tiene que revisar. */
export type Warning = { kind: string; detail: string }
