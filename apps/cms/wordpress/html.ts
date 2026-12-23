import type { DefaultTreeAdapterTypes } from 'parse5'

/** Lectura del HTML de WordPress ya analizado con parse5. */
export type Html = DefaultTreeAdapterTypes.ChildNode
export type Element = DefaultTreeAdapterTypes.Element
export type Document = DefaultTreeAdapterTypes.Document

export const isElement = (node: Html): node is Element => 'tagName' in node
export const attribute = (node: Element, name: string) => node.attrs.find(item => item.name === name)?.value
export const hasClass = (node: Element, name: string) => (attribute(node, 'class') ?? '').split(/\s+/).includes(name)
export const childrenOf = (node: Html | Document): Html[] => ('childNodes' in node ? node.childNodes : [])
/** En una línea y sin los espacios de ancho cero que deja el editor visual. */
export const clean = (value: string) =>
  value
    .replace(/\u200b/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Primeros elementos que cumplen la condición, en orden y sin buscar dentro de los hallados. */
export const select = (node: Html | Document, matches: (element: Element) => boolean): Element[] =>
  childrenOf(node).flatMap(child => (isElement(child) && matches(child) ? [child] : select(child, matches)))
export const find = (node: Html, tags: string[]) => select(node, element => tags.includes(element.tagName))

/** Texto visible de un nodo, con un espacio entre bloques. */
export function textOf(node: Html): string {
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterTypes.TextNode).value
  if (isElement(node) && ['script', 'style', 'noscript'].includes(node.tagName)) return ''
  const inner = childrenOf(node).map(textOf).join('')
  return isElement(node) && /^(p|div|li|h[1-6]|td|th|tr|br|figcaption)$/.test(node.tagName) ? ` ${inner} ` : inner
}

/** Texto visible en una línea; vacío si el elemento falta. */
export const visible = (node?: Element) => (node ? clean(textOf(node)) : '')
export const byClass = (node: Element | undefined, name: string) =>
  node ? select(node, item => hasClass(item, name)) : []
export const byId = (node: Element | undefined, id: string) =>
  node ? select(node, item => attribute(item, 'id') === id)[0] : undefined
export const elements = (node?: Element) => (node ? childrenOf(node).filter(isElement) : [])

/** «CONTROL DE CALIDAD» → «Control de calidad»: las mayúsculas son cosa del diseño. */
export const calm = (value: string) =>
  value === value.toUpperCase()
    ? (value.charAt(0) + value.slice(1).toLowerCase()).replace(/machu picchu/gi, 'Machu Picchu')
    : value

const words = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** Palabras de un texto que no están en otro, contando las repetidas. */
export function wordsLost(original: string, result: string): string[] {
  const left = new Map<string, number>()
  for (const word of words(result)) left.set(word, (left.get(word) ?? 0) + 1)
  return words(original).filter(word => {
    const count = left.get(word) ?? 0
    left.set(word, count - 1)
    return count <= 0
  })
}
