
import type { PublicPageV2 } from '../../adapters/public-page-v2'
import type { Locale } from '../../i18n'
import { PublicComposition } from './public-composition'
import { qaRouteHref, type QaRenderContext } from './qa-helpers'
import styles from './qa-page.module.css'

type Props = {
  page: PublicPageV2
  locale: Locale
  cmsOrigin: string | null
}

const qaBannerByLocale: Record<Locale, string> = {
  en: 'QA Preview — Non-indexable dynamic CMS page',
  es: 'Vista previa QA — Página dinámica del CMS no indexable',
  pt: 'Prévia de QA — Página dinâmica do CMS não indexável',
}

export function QaPageView({ page, locale, cmsOrigin }: Props) {
  const context: QaRenderContext = { locale, cmsOrigin, href: pathname => qaRouteHref(locale, pathname) }

  return (
    <main className={styles.main}>
      <p className={styles.qaBadge} role="note">
        {qaBannerByLocale[locale]}
      </p>
      <article lang={locale} className={styles.article}>
        <header className={styles.header}>
          <h1>{page.title}</h1>
          {page.summary ? <p className={styles.summary}>{page.summary}</p> : null}
        </header>
        <PublicComposition page={page} context={context} />
      </article>
    </main>
  )
}
