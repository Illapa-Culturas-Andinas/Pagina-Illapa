import { normalizePath, redirectSource } from '../../shared/paths.ts'
import { searchTexts, type Block, type ReviewedPage } from './review.ts'
import { significant, words } from './words.ts'

/** La ruta de un enlace si lleva a este mismo sitio; `null` si sale de él, es un correo o un ancla. */
export function ownPath(url: string, siteUrl: string): string | null {
  const link = url.trim()
  if (/^\/(?!\/)/.test(link)) return normalizePath(link.split(/[?#]/)[0]) ?? redirectSource(link)
  try {
    return new URL(link).host === new URL(siteUrl).host ? redirectSource(link) : null
  } catch {
    return null
  }
}

/** Las rutas de este sitio que enlazan los textos y botones visibles de una página, sin repetir. */
export function linkedPaths(blocks: readonly Block[] | null | undefined, siteUrl: string): string[] {
  const found = new Set<string>()
  const visit = (value: unknown, key = '') => {
    if (typeof value === 'string') {
      const path = /url$/i.test(key) ? ownPath(value, siteUrl) : null
      if (path) found.add(path)
    } else if (Array.isArray(value)) value.forEach(item => visit(item))
    else if (value && typeof value === 'object' && !(value as Block).hidden)
      for (const [name, item] of Object.entries(value)) visit(item, name)
  }
  visit(blocks ?? [])
  return [...found]
}

export type Linkable = { id: number; title: string; path: string; keyword?: string | null }

const maxIdeas = 6
/** Con menos de esto en común, la página solo comparte palabras sueltas. */
const enough = 0.75

/**
 * Páginas de las que habla un texto y a las que convendría enlazar, las más claras primero. Pesa más una palabra
 * que solo nombran unas pocas páginas («Salkantay») que una que está en todas («Cusco»).
 */
export function linkIdeas<T extends Linkable>(text: string, pages: readonly T[]): T[] {
  const topics = pages.map(page => new Set(significant(page.keyword || page.title)))
  const used = new Map<string, number>()
  for (const topic of topics) for (const word of topic) used.set(word, (used.get(word) ?? 0) + 1)
  const weight = (word: string) => Math.log(1 + pages.length / (used.get(word) ?? 1))
  const has = new Set(words(text))
  const sum = (list: string[]) => list.reduce((total, word) => total + weight(word), 0)
  return pages
    .flatMap((page, index) => {
      const topic = [...topics[index]]
      const common = sum(topic.filter(word => has.has(word)))
      return topic.length && common / sum(topic) >= enough ? [{ page, common }] : []
    })
    .sort((a, b) => b.common - a.common)
    .slice(0, maxIdeas)
    .map(({ page }) => page)
}

export type SitePage = ReviewedPage & { id: number; path?: string | null }
export type Twins<T> = { repeated: T[]; rivals: T[] }

/**
 * Las páginas de un mismo sitio que se pisan: con el mismo título o descripción en Google (`repeated`) o con la
 * misma búsqueda principal, aunque esté escrita en otro orden (`rivals`). Las ocultas a Google no compiten.
 */
export function twins<T extends SitePage>(pages: readonly T[]): Map<number, Twins<T>> {
  const seen = pages.filter(page => !page.seo?.noindex)
  const groups = (keyOf: (page: T) => string) => {
    const same = new Map<string, T[]>()
    for (const page of seen) {
      const key = keyOf(page)
      if (key) same.set(key, [...(same.get(key) ?? []), page])
    }
    return (page: T) => (same.get(keyOf(page)) ?? []).filter(other => other.id !== page.id)
  }
  const sameTitle = groups(page => words(searchTexts(page).title).join(' '))
  const sameDescription = groups(page => words(searchTexts(page).description).join(' '))
  const sameSearch = groups(page => [...new Set(significant(page.seo?.keyword))].sort().join(' '))
  return new Map(
    seen.map(page => [
      page.id,
      { repeated: [...new Set([...sameTitle(page), ...sameDescription(page)])], rivals: sameSearch(page) },
    ]),
  )
}
