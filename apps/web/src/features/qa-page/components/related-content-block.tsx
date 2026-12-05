import Link from 'next/link'
import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import { qaRouteHref, type QaRenderContext } from '../qa-helpers'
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
            <Link href={qaRouteHref(context.locale, item.pathname)}>{item.title}</Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
