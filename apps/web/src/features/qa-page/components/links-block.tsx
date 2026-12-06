import { InternalLink } from './internal-link'
import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import { isSafeHttpsUrl, type QaRenderContext } from '../qa-helpers'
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
            <InternalLink pathname={item.target.pathname} context={context}>
              {item.label || item.target.title}
            </InternalLink>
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
