import { InternalLink } from './internal-link'
import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import type { QaRenderContext } from '../qa-helpers'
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
      <InternalLink pathname={component.target.pathname} context={context} className={styles.ctaLink}>
        {component.label}
      </InternalLink>
    </section>
  )
}
