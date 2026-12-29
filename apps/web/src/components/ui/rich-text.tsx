import type { ReactNode } from 'react'
import type { RichTextInline, RichTextNode } from '@platform/contracts/content'
import { headingOf } from '../../lib/headings'
import { hrefOf, isExternal } from '../../lib/site'

function inline(nodes: RichTextInline[]): ReactNode[] {
  return nodes.map((node, index) => {
    if (node.type === 'break') return <br key={index} />
    if (node.type === 'link') {
      const external = isExternal(node.url)
      return (
        <a
          key={index}
          href={hrefOf(node.url)}
          {...(node.newTab || external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        >
          {inline(node.children)}
        </a>
      )
    }
    const text = node.italic ? <em>{node.text}</em> : node.text
    return node.bold ? <strong key={index}>{text}</strong> : <span key={index}>{text}</span>
  })
}

/** Texto enriquecido del contrato: solo párrafos, títulos, listas, citas y enlaces. `anchors`: sus títulos se pueden enlazar. */
export function RichText({ nodes, anchors = false }: { nodes: RichTextNode[]; anchors?: boolean }) {
  return (
    <div className="prose">
      {nodes.map((node, index) => {
        if (node.type === 'heading') {
          const Tag = `h${node.level}` as 'h2' | 'h3' | 'h4'
          return (
            <Tag key={index} id={anchors && node.level === 2 ? headingOf(node).id : undefined}>
              {inline(node.children)}
            </Tag>
          )
        }
        if (node.type === 'list') {
          const Tag = node.ordered ? 'ol' : 'ul'
          return (
            <Tag key={index}>
              {node.items.map((item, position) => (
                <li key={position}>{inline(item)}</li>
              ))}
            </Tag>
          )
        }
        if (node.type === 'quote') return <blockquote key={index}>{inline(node.children)}</blockquote>
        return <p key={index}>{inline(node.children)}</p>
      })}
    </div>
  )
}
