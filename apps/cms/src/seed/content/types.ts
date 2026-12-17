import type { ComponentType, SiteLocale } from '../../../../../packages/contracts/content.ts'
import type { ImageKey } from './images.ts'

/** Un texto en los tres idiomas; `Localize` elige el del sitio que se siembra. */
export type T = Record<SiteLocale, string>
export const t = (en: string, es: string, pt: string): T => ({ en, es, pt })
export type Localize = (value: T) => string

/** Bloque de siembra: datos de un componente. `image`/`images` nombran imágenes; `pages`, claves de
 * páginas; `autoTemplate` y `autoCategory`, claves de plantilla y de categoría. */
export type SeedBlock = { blockType: ComponentType; [field: string]: unknown }
export type SeedPage = {
  key: string
  template: string
  title: string
  slug?: string
  home?: boolean
  category?: string
  /** La página es la portada de su categoría (ocupa su dirección). */
  categoryIndex?: boolean
  /** Claves de otras categorías con las que se relaciona. */
  topics?: string[]
  byline?: { author: string; role?: string; reviewedAt?: string }
  excerpt: string
  image: ImageKey
  publishedAt?: string
  blocks: SeedBlock[]
}
/** Destino de un enlace de siembra: una página, una categoría o una dirección. */
export type SeedLink = { label: string; url?: string; page?: string; category?: string }
export type SeedContent = {
  tagline: string
  categories: { key: string; title: string; slug: string; parent?: string; description?: string; image?: ImageKey }[]
  menu: (SeedLink & { children?: SeedLink[]; image?: ImageKey; text?: string })[]
  secondaryMenu: SeedLink[]
  headerButton: SeedLink
  footer: { about: string; legal: string; columns: { title: string; links: SeedLink[] }[] }
  pages: SeedPage[]
}

export const line = (value: string) => ({ text: value })
