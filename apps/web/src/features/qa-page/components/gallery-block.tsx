import { resolveCmsAssetUrl, type PublicComponentV2 } from '../../../adapters/public-page-v2'
import type { QaRenderContext } from '../qa-helpers'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'gallery' }>
  context: QaRenderContext
}

export function GalleryBlock({ component, context }: Props) {
  return (
    <section className={styles.section}>
      {component.heading ? <h2>{component.heading}</h2> : null}
      <div className={styles.galleryGrid}>
        {component.items.map((item, index) => {
          const src = resolveCmsAssetUrl(item.image.urls.card, context.cmsOrigin)
          return (
            <figure key={index} className={styles.figure}>
              {src ? (
                // eslint-disable-next-line @next/next/no-img-element -- QA renders CMS-relative image URLs from CMS_BASE_URL
                <img src={src} alt={item.image.alt} loading="lazy" />
              ) : null}
              {item.caption ? <figcaption>{item.caption}</figcaption> : null}
            </figure>
          )
        })}
      </div>
    </section>
  )
}
