import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5'
import { parseVideo } from '../src/catalog/video.ts'
import { attribute, childrenOf, clean, find, isElement, textOf, wordsLost, type Element, type Html } from './html.ts'
import type { Block, LexicalNode, SourceImage, Warning } from './types.ts'

/**
 * Convierte el HTML del editor de WordPress en componentes del catálogo. Función pura: no lee la
 * red ni la base. Lo que no tiene equivalente se devuelve como aviso, nunca se pierde en silencio.
 */
export type Links = (href: string) => { url: string; broken?: boolean } | null
export type Converted = { blocks: Block[]; warnings: Warning[] }

/** Tope de componentes de una página en el CMS (`maxRows` de `components`) y de imágenes por galería. */
const maxBlocks = 60
const maxGallery = 24
/** Filas por tabla en el catálogo; una más larga se reparte en varias con la misma cabecera. */
const maxRows = 40

const bold = 1
const italic = 2
const base = { direction: 'ltr', format: '', indent: 0, version: 1 }

/** La imagen original: WordPress enlaza copias reducidas (`foto-300x176.webp`). */
export const originalImage = (url: string) => url.replace(/-\d{2,4}x\d{2,4}(?=\.[a-z]+$)/i, '')

/** Imágenes de un trozo de página, sin repetir. */
export const imagesOf = (node: Element | undefined): SourceImage[] => {
  const found = (node ? find(node, ['img']) : []).flatMap(img => {
    const src = attribute(img, 'src') ?? ''
    return /^https:/.test(src) ? [{ url: originalImage(src), alt: clean(attribute(img, 'alt') ?? '') }] : []
  })
  return found.filter((image, index) => found.findIndex(item => item.url === image.url) === index)
}

/** Una lista de un solo elemento con varios párrafos dentro no es una lista: envuelve el texto entero. */
const isWrapper = (list: Element) => find(list, ['li']).length === 1 && find(list, ['p']).length > 2

/** Salto entre dos bloques: sobra si no hay texto antes o si ya hay otro salto. */
const softBreak: LexicalNode = { type: 'softbreak' }

/** Une textos seguidos con el mismo formato y quita los espacios de los extremos. */
function tidy(nodes: LexicalNode[]): LexicalNode[] {
  const out: LexicalNode[] = []
  for (const node of nodes) {
    const last = out.at(-1)
    if (node.type === 'softbreak') {
      if (last && last.type !== 'linebreak') out.push({ type: 'linebreak', version: 1 })
    } else if (last?.type === 'linebreak' && node.type === 'text' && !String(node.text).trim()) continue
    else if (node.type === 'text' && last?.type === 'text' && last.format === node.format) {
      last.text = `${last.text}${node.text}`.replace(/ {2,}/g, ' ')
    } else out.push({ ...node })
  }
  const blank = (node?: LexicalNode) =>
    node?.type === 'linebreak' || (node?.type === 'text' && !String(node.text).trim())
  while (blank(out[0])) out.shift()
  while (blank(out.at(-1))) out.pop()
  if (out[0]?.type === 'text') out[0].text = String(out[0].text).trimStart()
  const last = out.at(-1)
  if (last?.type === 'text') last.text = String(last.text).trimEnd()
  return out
}

export function convert(html: string, links: Links): Converted {
  const blocks: Block[] = []
  const warnings: Warning[] = []
  let body: LexicalNode[] = []
  const warn = (kind: string, detail: string) => void warnings.push({ kind, detail: clean(detail).slice(0, 200) })
  const flush = () => {
    if (body.length) blocks.push({ blockType: 'rich-text', body })
    body = []
  }
  const push = (block: Block) => {
    flush()
    blocks.push(block)
  }

  function inline(nodes: Html[], format = 0): LexicalNode[] {
    return nodes.flatMap((node): LexicalNode[] => {
      if (node.nodeName === '#text') {
        const text = (node as DefaultTreeAdapterTypes.TextNode).value.replace(/[\s\u00a0]+/g, ' ')
        return text ? [{ type: 'text', text, format, detail: 0, mode: 'normal', style: '', version: 1 }] : []
      }
      if (!isElement(node)) return []
      const { tagName } = node
      if (tagName === 'br') return [{ type: 'linebreak', version: 1 }]
      if (tagName === 'script' || tagName === 'style') return []
      if (tagName === 'strong' || tagName === 'b') return inline(node.childNodes, format | bold)
      if (tagName === 'em' || tagName === 'i') return inline(node.childNodes, format | italic)
      if (tagName === 'a') {
        const href = attribute(node, 'href')?.trim() ?? ''
        const children = inline(node.childNodes, format)
        const target = href && children.length ? links(href) : null
        if (target?.broken) warn('enlace-roto', href)
        if (!target) {
          if (href && children.length) warn('enlace-quitado', href)
          return children
        }
        const newTab = attribute(node, 'target') === '_blank'
        return [
          { ...base, version: 3, type: 'link', fields: { linkType: 'custom', url: target.url, newTab }, children },
        ]
      }
      const children = inline(node.childNodes, format)
      // Un bloque dentro de un elemento de lista (<li><div>…</div><div>…</div></li>) va en su propia línea.
      return /^(p|div|h[1-6]|li)$/.test(tagName) ? [softBreak, ...children, softBreak] : children
    })
  }

  const paragraph = (nodes: Html[], type: 'paragraph' | 'quote' = 'paragraph') => {
    const children = tidy(inline(nodes))
    if (children.length)
      body.push({ ...base, type, ...(type === 'quote' ? {} : { textFormat: 0, textStyle: '' }), children })
  }

  /** Elementos de una lista. El contrato no anida listas: los de dentro siguen a su elemento. */
  const itemsOf = (list: Element): LexicalNode[][] =>
    list.childNodes.filter(isElement).flatMap(item => {
      if (item.tagName === 'ul' || item.tagName === 'ol') return itemsOf(item)
      const nested = item.childNodes.filter(
        (child): child is Element => isElement(child) && (child.tagName === 'ul' || child.tagName === 'ol'),
      )
      const own = tidy(inline(item.childNodes.filter(child => !nested.includes(child as Element))))
      return [...(own.length ? [own] : []), ...nested.flatMap(itemsOf)]
    })
  const list = (items: LexicalNode[][], ordered: boolean) => {
    if (!items.length) return
    body.push({
      ...base,
      type: 'list',
      listType: ordered ? 'number' : 'bullet',
      tag: ordered ? 'ol' : 'ul',
      start: 1,
      children: items.map((children, index) => ({ ...base, type: 'listitem', value: index + 1, children })),
    })
  }

  const imageOf = (node: Element): SourceImage | null => {
    const src = attribute(node, 'src') ?? ''
    if (!/^https:\/\//.test(src)) {
      warn('imagen-omitida', src)
      return null
    }
    return { url: originalImage(src), alt: clean(attribute(node, 'alt') ?? '') }
  }

  /** Una figura: su imagen con pie, o una galería si trae varias. */
  function figure(node: Element) {
    const inner = find(node, ['figure'])
    const units = (inner.length ? inner : [node]).flatMap(unit => {
      const caption = find(unit, ['figcaption'])[0]
      return find(unit, ['img']).flatMap(img => {
        const image = imageOf(img)
        return image ? [{ image, caption: caption && clean(textOf(caption)) }] : []
      })
    })
    const captioned = units.some(unit => unit.caption)
    if (units.length < 2 || captioned) {
      for (const { image, caption } of units) push({ blockType: 'image', image, ...(caption ? { caption } : {}) })
    } else {
      for (let start = 0; start < units.length; start += maxGallery)
        push({ blockType: 'gallery', images: units.slice(start, start + maxGallery).map(unit => unit.image) })
    }
    const own = inner.length ? childrenOf(node).find(child => isElement(child) && child.tagName === 'figcaption') : null
    if (own) paragraph(childrenOf(own))
  }

  function table(node: Element) {
    const rows = find(node, ['tr']).map(row => find(row, ['td', 'th']))
    if (!rows.length) return
    const width = Math.max(...rows.map(row => row.length))
    const merged = rows
      .flat()
      .some(cell => /^([2-9]|\d\d)/.test(attribute(cell, 'colspan') ?? attribute(cell, 'rowspan') ?? ''))
    if (merged) warn('tabla-con-celdas-unidas', textOf(node))
    if (find(node, ['a']).length) warn('enlaces-en-tabla', textOf(node))
    const cells = rows.map(row =>
      Array.from({ length: width }, (_, index) => (row[index] ? clean(textOf(row[index])) : '')),
    )
    const [head, ...rest] = cells
    // Una columna sin nombre desaparecería al leerla y movería las demás.
    const columns = head.map(cell => cell || '—')
    if (!rest.length) return paragraph(rows[0].flatMap(cell => cell.childNodes))
    for (let start = 0; start < rest.length; start += maxRows)
      push({ blockType: 'table', columns, rows: rest.slice(start, start + maxRows) })
  }

  function frame(node: Element) {
    const src = attribute(node, 'src') ?? attribute(node, 'data-src') ?? ''
    if (parseVideo(src)) return push({ blockType: 'video', url: src.split('?')[0], title: attribute(node, 'title') })
    // Un mapa incrustado de Google lleva sus coordenadas (!2d longitud, !3d latitud); uno de búsqueda, solo un nombre.
    const longitude = /!2d(-?\d+(?:\.\d+)?)/.exec(src)?.[1]
    const latitude = /!3d(-?\d+(?:\.\d+)?)/.exec(src)?.[1]
    if (longitude && latitude)
      return push({ blockType: 'map', latitude: Number(latitude), longitude: Number(longitude), zoom: 14 })
    const place = /[?&]q=([^&]*)/.exec(src)?.[1]
    if (place) return warn('mapa-sin-coordenadas', decodeURIComponent(place.replace(/\+/g, ' ')))
    warn('contenido-incrustado', src)
  }

  function walk(nodes: Html[]) {
    let loose: Html[] = []
    const settle = () => {
      paragraph(loose)
      loose = []
    }
    for (const node of nodes) {
      if (!isElement(node)) {
        if (node.nodeName === '#text') loose.push(node)
        continue
      }
      const tag = node.tagName
      if (/^(a|b|br|code|em|font|i|mark|small|span|strong|sub|sup|u)$/.test(tag) && !find(node, ['img']).length) {
        loose.push(node)
        continue
      }
      settle()
      if (/^h[1-6]$/.test(tag)) {
        const children = tidy(inline(node.childNodes))
        const level = Math.min(4, Math.max(2, Number(tag[1])))
        if (children.length) body.push({ ...base, type: 'heading', tag: `h${level}`, children })
      } else if (tag === 'p' && !find(node, ['img', 'iframe']).length) paragraph(node.childNodes)
      else if (tag === 'blockquote') paragraph(node.childNodes, 'quote')
      else if ((tag === 'ul' || tag === 'ol') && isWrapper(node)) walk(find(node, ['li'])[0].childNodes)
      else if (tag === 'ul' || tag === 'ol') list(itemsOf(node), tag === 'ol')
      else if (tag === 'li')
        list(
          [tidy(inline(node.childNodes))].filter(item => item.length),
          false,
        )
      else if (tag === 'table') table(node)
      else if (tag === 'iframe') frame(node)
      else if (tag === 'img') {
        const image = imageOf(node)
        if (image) push({ blockType: 'image', image })
      } else if (tag === 'figure' && find(node, ['img']).length && !find(node, ['table', 'iframe']).length) figure(node)
      else if (tag === 'script' || tag === 'video' || tag === 'form')
        warn('contenido-incrustado', `<${tag}> ${attribute(node, 'src') ?? ''}`)
      else if (tag !== 'style' && tag !== 'hr') walk(node.childNodes)
    }
    settle()
  }

  walk(parseFragment(html).childNodes)
  flush()
  return { blocks: withinLimit(blocks, warn), warnings }
}

/** Si la página pasa del tope de componentes, junta las imágenes seguidas en galerías. */
function withinLimit(blocks: Block[], warn: (kind: string, detail: string) => void): Block[] {
  if (blocks.length <= maxBlocks) return blocks
  const out: Block[] = []
  for (const block of blocks) {
    const last = out.at(-1)
    if (block.blockType === 'image' && last?.blockType === 'gallery' && last.images.length < maxGallery) {
      last.images.push(block.image)
    } else if (block.blockType === 'image' && last?.blockType === 'image') {
      out[out.length - 1] = { blockType: 'gallery', images: [last.image, block.image] }
    } else out.push(block)
  }
  warn('imagenes-agrupadas', `${blocks.length} componentes pasan a ${out.length}; se pierden pies de imagen`)
  if (out.length > maxBlocks) throw new Error(`La página necesita ${out.length} componentes y el tope es ${maxBlocks}.`)
  return out
}

const lexicalText = (nodes: LexicalNode[]): string =>
  nodes
    .map(node =>
      node.type === 'linebreak'
        ? ' '
        : typeof node.text === 'string'
          ? node.text
          : `${lexicalText(node.children ?? [])}`,
    )
    .join('')

/** Texto de los componentes, para compararlo con el original. */
export const blocksText = (blocks: Block[]): string =>
  blocks
    .map(block => {
      if (block.blockType === 'rich-text')
        return block.body
          .map(node =>
            node.type === 'list'
              ? (node.children ?? []).map(item => lexicalText([item])).join(' ')
              : lexicalText([node]),
          )
          .join(' ')
      if (block.blockType === 'image') return block.caption ?? ''
      if (block.blockType === 'table') return [block.columns, ...block.rows].flat().join(' ')
      return ''
    })
    .join(' ')

/** Palabras del original que no llegaron a los componentes. Vacío: el texto se conserva entero. */
export const missingWords = (html: string, blocks: Block[]): string[] =>
  wordsLost(parseFragment(html).childNodes.map(textOf).join(' '), blocksText(blocks))
