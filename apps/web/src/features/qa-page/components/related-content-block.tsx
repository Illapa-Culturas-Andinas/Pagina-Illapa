import { InternalLink } from './internal-link'
import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import type { QaRenderContext } from '../qa-helpers'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'related-content' }>
  context: QaRenderContext
}

export function RelatedContentBlock({ component, context }: Props) {
  return (
    <section className={styles.section}>
      <h2>{component.heading}</h2>
      <ul className={styles.linksList}>
        {component.items.map((item, index) => (
          <li key={`${item.pathname}-${index}`}>
            <InternalLink pathname={item.pathname} context={context}>{item.title}</InternalLink>
          </li>
        ))}
      </ul>
    </section>
  )
}
