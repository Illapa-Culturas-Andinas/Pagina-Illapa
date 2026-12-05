import Link from 'next/link'
import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import { isSafeHttpsUrl, qaRouteHref, type QaRenderContext } from '../qa-helpers'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'links' }>
  context: QaRenderContext
}

export function LinksBlock({ component, context }: Props) {
  return (
    <ul className={styles.linksList}>
      {component.items.map((item, index) => (
        <li key={index}>
          {item.kind === 'internal' ? (
            <Link href={qaRouteHref(context.locale, item.target.pathname)}>
              {item.label || item.target.title}
            </Link>
          ) : isSafeHttpsUrl(item.url) ? (
            <a href={item.url} rel="noopener noreferrer">
              {item.label}
            </a>
          ) : (
            <span>{item.label}</span>
          )}
        </li>
      ))}
    </ul>
  )
}
