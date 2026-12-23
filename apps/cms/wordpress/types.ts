import type { SiteLocale } from '@platform/contracts/content'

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
  | { blockType: 'rich-text'; body: LexicalNode[] }
  | { blockType: 'image'; image: SourceImage; caption?: string }
  | { blockType: 'gallery'; images: SourceImage[] }
  | { blockType: 'table'; columns: string[]; rows: string[][] }
  | { blockType: 'video'; url: string; title?: string }
  | { blockType: 'map'; latitude: number; longitude: number; zoom: number }

export type LexicalNode = { type: string; children?: LexicalNode[]; [field: string]: unknown }

/** Lo que no se pudo trasladar igual y alguien tiene que revisar. */
export type Warning = { kind: string; detail: string }
