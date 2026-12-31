import type { RichTextInline, RichTextNode } from '@platform/contracts/content'

const inline = (children: RichTextInline[]): string =>
  children
    .map(child => (child.type === 'text' ? child.text : child.type === 'break' ? '\n' : inline(child.children)))
    .join('')

/** El texto enriquecido como texto plano: un párrafo por nodo, separados por una línea en blanco. */
export const plainText = (nodes: RichTextNode[]): string =>
  nodes
    .map(node =>
      node.type === 'list' ? node.items.map(item => `- ${inline(item)}`).join('\n') : inline(node.children).trim(),
    )
    .filter(Boolean)
    .join('\n\n')
