import type { RichTextInline, RichTextNode } from '../../../../../packages/contracts/content.ts'

/** Reduce el árbol del editor (Lexical) a los nodos del contrato. Lo que no se
 * reconoce se descarta: la web nunca recibe HTML ni nodos desconocidos. */
type Node = {
  type?: string
  children?: Node[]
  text?: string
  format?: number | string
  tag?: string
  listType?: string
  fields?: { url?: string; newTab?: boolean }
}

export function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const url = value.trim()
  if (/^\/(?!\/)/.test(url) || /^#/.test(url)) return url
  return /^(https?:|mailto:|tel:)/i.test(url) ? url : null
}

function inline(nodes: Node[] = []): RichTextInline[] {
  return nodes.flatMap((node): RichTextInline[] => {
    if (node.type === 'text' && node.text) {
      const format = typeof node.format === 'number' ? node.format : 0
      return [
        {
          type: 'text',
          text: node.text,
          ...(format & 1 ? { bold: true } : {}),
          ...(format & 2 ? { italic: true } : {}),
        },
      ]
    }
    if (node.type === 'linebreak') return [{ type: 'break' }]
    if (node.type === 'link' || node.type === 'autolink') {
      const url = safeUrl(node.fields?.url)
      const children = inline(node.children)
      return url ? [{ type: 'link', url, newTab: Boolean(node.fields?.newTab), children }] : children
    }
    return inline(node.children)
  })
}

export function richText(value: unknown): RichTextNode[] {
  const root = (value as { root?: Node } | null)?.root
  return (root?.children ?? []).flatMap((node): RichTextNode[] => {
    if (node.type === 'heading') {
      const level = Math.min(4, Math.max(2, Number(node.tag?.slice(1)) || 2)) as 2 | 3 | 4
      return [{ type: 'heading', level, children: inline(node.children) }]
    }
    if (node.type === 'list')
      return [
        {
          type: 'list',
          ordered: node.listType === 'number',
          items: (node.children ?? []).map(item => inline(item.children)),
        },
      ]
    if (node.type === 'quote') return [{ type: 'quote', children: inline(node.children) }]
    if (node.type === 'paragraph') {
      const children = inline(node.children)
      return children.length ? [{ type: 'paragraph', children }] : []
    }
    return []
  })
}

/** Texto plano en el formato del editor: lo usa la siembra de contenido. */
export function lexical(...blocks: (string | { heading: string } | { list: string[] })[]) {
  const text = (value: string) => ({
    type: 'text',
    text: value,
    format: 0,
    detail: 0,
    mode: 'normal',
    style: '',
    version: 1,
  })
  const base = { direction: 'ltr', format: '', indent: 0, version: 1 }
  return {
    root: {
      ...base,
      type: 'root',
      children: blocks.map(block =>
        typeof block === 'string'
          ? { ...base, type: 'paragraph', textFormat: 0, textStyle: '', children: [text(block)] }
          : 'heading' in block
            ? { ...base, type: 'heading', tag: 'h2', children: [text(block.heading)] }
            : {
                ...base,
                type: 'list',
                listType: 'bullet',
                tag: 'ul',
                start: 1,
                children: block.list.map((item, index) => ({
                  ...base,
                  type: 'listitem',
                  value: index + 1,
                  children: [text(item)],
                })),
              },
      ),
    },
  }
}
