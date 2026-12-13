import type { ReactNode } from 'react'
import type { RichTextInline, RichTextNode } from '../../../../packages/contracts/content.ts'
import { href, isExternal, type Market } from '../lib/sites'

function inline(nodes: RichTextInline[], market: Market): ReactNode[] {
  return nodes.map((node, index) => {
    if (node.type === 'break') return <br key={index} />
    if (node.type === 'link') {
      const external = isExternal(node.url)
      return <a key={index} href={href(market, node.url)} {...(node.newTab || external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{inline(node.children, market)}</a>
    }
    const text = node.italic ? <em>{node.text}</em> : node.text
    return node.bold ? <strong key={index}>{text}</strong> : <span key={index}>{text}</span>
  })
}

/** Texto enriquecido del contrato: solo párrafos, títulos, listas, citas y enlaces. */
export function RichText({ nodes, market }: { nodes: RichTextNode[]; market: Market }) {
  return <div className="prose">{nodes.map((node, index) => {
    if (node.type === 'heading') { const Tag = `h${node.level}` as 'h2' | 'h3' | 'h4'; return <Tag key={index}>{inline(node.children, market)}</Tag> }
    if (node.type === 'list') { const Tag = node.ordered ? 'ol' : 'ul'; return <Tag key={index}>{node.items.map((item, position) => <li key={position}>{inline(item, market)}</li>)}</Tag> }
    if (node.type === 'quote') return <blockquote key={index}>{inline(node.children, market)}</blockquote>
    return <p key={index}>{inline(node.children, market)}</p>
  })}</div>
}
