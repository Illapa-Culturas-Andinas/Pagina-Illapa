import Link from 'next/link'
import type { ReactNode } from 'react'
import type { PublicComponentV2, RichNode } from '../../../adapters/public-page-v2'
import type { Locale } from '../../../i18n'
import { qaRouteHref, type QaRenderContext } from '../qa-helpers'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'rich-text' }>
  context: QaRenderContext
}

const BOLD_FORMAT = 1
const ITALIC_FORMAT = 2

const richHeadingTags = {
  h2: 'h2',
  h3: 'h3',
  h4: 'h4',
  h5: 'h5',
  h6: 'h6',
} as const

function renderTextNode(node: RichNode): ReactNode {
  let content: ReactNode = node.text ?? ''
  const format = typeof node.format === 'number' ? node.format : 0
  if (format & BOLD_FORMAT) {
    content = <strong>{content}</strong>
  }
  if (format & ITALIC_FORMAT) {
    content = <em>{content}</em>
  }
  return content
}

function renderRichNode(node: RichNode, locale: Locale, key: number): ReactNode {
  const children = node.children?.map((child, index) => renderRichNode(child, locale, index)) ?? null

  switch (node.type) {
    case 'root':
      return <div key={key} className={styles.richText}>{children}</div>
    case 'paragraph':
      return <p key={key}>{children}</p>
    case 'heading': {
      const tagKey = node.tag && Object.hasOwn(richHeadingTags, node.tag)
        ? (node.tag as keyof typeof richHeadingTags)
        : 'h2'
      const Tag = richHeadingTags[tagKey]
      return <Tag key={key}>{children}</Tag>
    }
    case 'quote':
      return <blockquote key={key}>{children}</blockquote>
    case 'list':
      return node.listType === 'number'
        ? <ol key={key} start={node.start}>{children}</ol>
        : <ul key={key}>{children}</ul>
    case 'listitem':
      return <li key={key} value={node.value}>{children}</li>
    case 'linebreak':
      return <br key={key} />
    case 'span':
      return <span key={key}>{children}</span>
    case 'text':
      return <span key={key}>{renderTextNode(node)}</span>
    case 'link':
      return node.pathname
        ? <Link key={key} href={qaRouteHref(locale, node.pathname)}>{children}</Link>
        : <span key={key}>{children}</span>
    default:
      return null
  }
}

export function RichTextBlock({ component, context }: Props) {
  return <section className={styles.section}>{renderRichNode(component.body, context.locale, 0)}</section>
}
