
import { componentKey, type PublicPageV2 } from '../../adapters/public-page-v2'
import { InternalLink } from './components/internal-link'
import { renderQaComponent } from './components/registry'
import { getBreadcrumbLabel, type QaRenderContext } from './qa-helpers'
import styles from './qa-page.module.css'

export function PublicComposition({ page, context }: {
  page: Pick<PublicPageV2, 'breadcrumbs' | 'components'>
  context: QaRenderContext
}) {
  return <>
    {page.breadcrumbs.length > 0 && (
      <nav aria-label={getBreadcrumbLabel(context.locale)} className={styles.breadcrumbs}>
        <ol>
          {page.breadcrumbs.map((crumb, index) => (
            <li key={`${crumb.pathname}-${index}`}>
              <InternalLink pathname={crumb.pathname} context={context}>{crumb.title}</InternalLink>
            </li>
          ))}
        </ol>
      </nav>
    )}
    {page.components.map((component, index) => renderQaComponent(component, context, componentKey(component, index)))}
  </>
}
