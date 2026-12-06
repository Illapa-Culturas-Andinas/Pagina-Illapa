import Link from 'next/link'
import { componentKey, type PublicPageV2 } from '../../adapters/public-page-v2'
import type { Locale } from '../../i18n'
import { renderQaComponent } from './components/registry'
import { getBreadcrumbLabel, qaRouteHref, type QaRenderContext } from './qa-helpers'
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
  const context: QaRenderContext = { locale, cmsOrigin }

  return (
    <main className={styles.main}>
      <p className={styles.qaBadge} role="note">
        {qaBannerByLocale[locale]}
      </p>

      {page.breadcrumbs.length > 0 ? (
        <nav aria-label={getBreadcrumbLabel(locale)} className={styles.breadcrumbs}>
          <ol>
            {page.breadcrumbs.map((crumb, index) => (
              <li key={`${crumb.pathname}-${index}`}>
                <Link href={qaRouteHref(locale, crumb.pathname)}>{crumb.title}</Link>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}

      <article lang={locale} className={styles.article}>
        <header className={styles.header}>
          <h1>{page.title}</h1>
          {page.summary ? <p className={styles.summary}>{page.summary}</p> : null}
        </header>

        {page.components.map((component, index) => renderQaComponent(component, context, componentKey(component, index)))}
      </article>
    </main>
  )
}
