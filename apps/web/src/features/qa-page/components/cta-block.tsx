import Link from 'next/link'
import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import { qaRouteHref, type QaRenderContext } from '../qa-helpers'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'cta' }>
  context: QaRenderContext
}

export function CtaBlock({ component, context }: Props) {
  return (
    <section className={styles.cta}>
      <h2>{component.heading}</h2>
      {component.text ? <p>{component.text}</p> : null}
      <Link href={qaRouteHref(context.locale, component.target.pathname)} className={styles.ctaLink}>
        {component.label}
      </Link>
    </section>
  )
}
