import { resolveCmsAssetUrl, type PublicComponentV2 } from '../../../adapters/public-page-v2'
import type { QaRenderContext } from '../qa-helpers'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'image' }>
  context: QaRenderContext
}

export function ImageBlock({ component, context }: Props) {
  const src = resolveCmsAssetUrl(component.image.urls.card, context.cmsOrigin)
  return (
    <section className={styles.section}>
      {component.heading ? <h2>{component.heading}</h2> : null}
      <figure className={styles.figure}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- QA renders CMS-relative image URLs from CMS_BASE_URL
          <img src={src} alt={component.image.alt} loading="lazy" />
        ) : null}
      </figure>
    </section>
  )
}
