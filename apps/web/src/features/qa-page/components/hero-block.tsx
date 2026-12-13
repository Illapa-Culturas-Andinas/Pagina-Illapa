import { resolveCmsAssetUrl, type PublicComponentV2 } from '../../../adapters/public-page-v2'
import type { QaRenderContext } from '../qa-helpers'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'hero' }>
  context: QaRenderContext
}

export function HeroBlock({ component, context }: Props) {
  const src = resolveCmsAssetUrl(component.image.urls.hero, context.cmsOrigin)
  return (
    <section className={styles.hero}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- QA renders CMS-relative image URLs from CMS_BASE_URL
        <img src={src} alt={component.image.alt} className={styles.heroImage} />
      ) : null}
      <div className={styles.heroBody}>
        <h2>{component.heading}</h2>
        {component.text ? <p>{component.text}</p> : null}
      </div>
    </section>
  )
}
