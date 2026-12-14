import Link from 'next/link'
import type { PublicPage, PublicSite } from '../../../../../packages/contracts/content.ts'
import { longDate, messagesFor, type Messages } from '../../lib/messages'
import { apiUrl, type Market } from '../../lib/site'
import { Blocks } from '../blocks'
import type { BlockContext } from '../blocks/types'
import { Icon } from '../ui/icon'
import { anchorsOf, factsOf, layoutOf } from './layout'
import './page.css'

function Breadcrumbs({ page, text }: { page: PublicPage; text: Messages }) {
  if (page.path === '/') return null
  return (
    <nav className="crumbs" aria-label={text.breadcrumb}>
      <ol>
        <li>
          <Link href="/" prefetch={false}>
            {text.home}
          </Link>
        </li>
        {page.category && (
          <li>
            <a href={page.category.path}>{page.category.title}</a>
          </li>
        )}
        <li aria-current="page">{page.title}</li>
      </ol>
    </nav>
  )
}

/** Índice de las secciones de un tour: enlaces a las anclas de la columna de contenido. */
function SectionTabs({ anchors, text }: { anchors: ReturnType<typeof anchorsOf>; text: Messages }) {
  if (anchors.length < 2) return null
  const labels = {
    details: text.tabDetails,
    itinerary: text.tabItinerary,
    included: text.tabIncluded,
    prices: text.tabPrices,
    faq: text.tabFaq,
  }
  return (
    <nav className="page__tabs" aria-label={text.menu}>
      <ul>
        {anchors.map(anchor => (
          <li key={anchor}>
            <a href={`#${anchor}`}>{labels[anchor]}</a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/**
 * Una página del CMS. Sus componentes llegan en el orden de la plantilla; aquí se reparten
 * según la maquetación de esa plantilla (page/layout.ts) y se añaden las migas y la fecha.
 */
export function PageView({ page, site, market }: { page: PublicPage; site: PublicSite | null; market: Market }) {
  const text = messagesFor(market.locale)
  const layout = layoutOf(page)
  const startsWithHero = page.components[0]?.type === 'hero'
  const columns = layout.main.length > 0 || layout.aside.length > 0
  const context: Omit<BlockContext, 'first' | 'placement'> = {
    market,
    text,
    apiUrl: apiUrl(),
    site: { whatsapp: site?.contact.whatsapp, email: site?.contact.email },
    page: {
      template: page.template,
      title: page.title,
      category: page.category,
      publishedAt: page.publishedAt,
      facts: factsOf(page.components),
    },
  }
  const h1 = startsWithHero ? page.components[0].id : undefined

  return (
    <article className={`page page--${page.template ?? 'free'}${startsWithHero ? ' page--with-hero' : ''}`}>
      {!startsWithHero && (
        <header className="page__header wrap">
          <Breadcrumbs page={page} text={text} />
          <h1>{page.title}</h1>
          {page.excerpt && <p>{page.excerpt}</p>}
        </header>
      )}

      <div className="page__full">
        <Blocks components={layout.top} h1={h1} context={{ ...context, placement: 'full' }} />
      </div>

      {columns ? (
        <div className="page__columns wrap">
          <div className="page__main">
            {startsWithHero && <Breadcrumbs page={page} text={text} />}
            {page.template === 'blog' && page.publishedAt && (
              <p className="page__date">
                <Icon name="clock" />
                <time dateTime={page.publishedAt}>{longDate(page.publishedAt, market.locale)}</time>
              </p>
            )}
            {page.template === 'tour' && <SectionTabs anchors={anchorsOf(layout.main)} text={text} />}
            <Blocks components={layout.main} context={{ ...context, placement: 'column' }} />
          </div>
          <aside className="page__aside">
            <Blocks components={layout.aside} context={{ ...context, placement: 'aside' }} />
          </aside>
        </div>
      ) : null}

      <div className="page__full">
        <Blocks components={layout.bottom} context={{ ...context, placement: 'full' }} />
      </div>

      {page.components.length === 0 && <p className="wrap page__empty">{text.empty}</p>}
    </article>
  )
}
