import type { PublicPage, PublicSite } from '@platform/contracts/content'
import { longDate, messagesFor, type Messages } from '../../lib/messages'
import { contentsOf, type Heading } from '../../lib/headings'
import { apiUrl, hrefOf, turnstileKey, type Market } from '../../lib/site'
import { trailOf } from '../../lib/trail'
import { Blocks } from '../blocks'
import type { BlockContext } from '../blocks/types'
import { Icon } from '../ui/icon'
import { ClaimForm } from '../forms/claim-form'
import { Breadcrumbs } from './breadcrumbs'
import { anchorsOf, departureOf, factsOf, filterable, kindOf, layoutOf, overviewOf } from './layout'
import './page.css'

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

/** Índice de un artículo largo: enlaces a sus secciones. */
function Contents({ headings, text }: { headings: Heading[]; text: Messages }) {
  if (!headings.length) return null
  return (
    <nav className="page__contents" aria-labelledby="contents">
      <h2 id="contents">{text.contents}</h2>
      <ol>
        {headings.map(heading => (
          <li key={heading.id}>
            <a href={`#${heading.id}`}>{heading.label}</a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** Quién firma un artículo y cuándo se publicó y se revisó: lo ven las personas y lo leen los buscadores. */
function Byline({ page, text, locale }: { page: PublicPage; text: Messages; locale: Market['locale'] }) {
  if (!page.author && !page.publishedAt && !page.reviewedAt) return null
  return (
    <p className="page__byline">
      {page.author && (
        <span>
          {text.by} <strong>{page.author.name}</strong>
          {page.author.role ? `, ${page.author.role}` : ''}
        </span>
      )}
      {page.publishedAt && (
        <span>
          <Icon name="clock" />
          <time dateTime={page.publishedAt}>{longDate(page.publishedAt, locale)}</time>
        </span>
      )}
      {page.reviewedAt && (
        <span>
          {text.reviewed} <time dateTime={page.reviewedAt}>{longDate(page.reviewedAt, locale)}</time>
        </span>
      )}
    </p>
  )
}

/** Secciones del sitio con las que se relaciona la página: enlaces internos hacia sus destinos y temas. */
function Topics({ page, text }: { page: PublicPage; text: Messages }) {
  if (!page.topics.length) return null
  return (
    <nav className="page__topics" aria-label={text.relatedTopics}>
      <h2>{text.relatedTopics}</h2>
      <ul>
        {page.topics.map(topic => (
          <li key={topic.path}>
            <a href={hrefOf(topic.path)}>{topic.title}</a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** Paginación de un listado. Cada página es una dirección propia (`?page=2`) que se puede enlazar e indexar. */
function Pagination({ page, text }: { page: PublicPage; text: Messages }) {
  const { page: current, totalPages } = page.pagination!
  const href = (number: number) => hrefOf(number === 1 ? page.path : `${page.path}?page=${number}`)
  const numbers = Array.from({ length: totalPages }, (_, index) => index + 1).filter(
    number => number === 1 || number === totalPages || Math.abs(number - current) <= 2,
  )
  return (
    <nav className="pagination wrap" aria-label={text.pagination}>
      {current > 1 && (
        <a rel="prev" href={href(current - 1)}>
          {text.previous}
        </a>
      )}
      <ol>
        {numbers.map((number, index) => (
          <li key={number} className={index > 0 && number - numbers[index - 1] > 1 ? 'pagination__gap' : undefined}>
            <a href={href(number)} {...(number === current ? { 'aria-current': 'page' as const } : {})}>
              {number}
            </a>
          </li>
        ))}
      </ol>
      {current < totalPages && (
        <a rel="next" href={href(current + 1)}>
          {text.next}
        </a>
      )}
    </nav>
  )
}

/**
 * Una página del CMS. Sus componentes llegan en el orden de la plantilla; aquí se reparten
 * según la maquetación de esa plantilla (page/layout.ts) y se añaden las migas y la fecha.
 */
export function PageView({ page, site, market }: { page: PublicPage; site: PublicSite | null; market: Market }) {
  const kind = kindOf(page.template, page.path)
  const text = messagesFor(market.locale)
  const layout = layoutOf(page)
  const startsWithHero = page.components[0]?.type === 'hero'
  const columns = layout.main.length > 0 || layout.aside.length > 0
  // En un listado las migas van bajo la portada; el del blog y el que se filtra las colocan ellos mismos.
  const underHero = startsWithHero && !columns && page.path !== '/' && kind !== 'journal' && !filterable(page)
  const crumbs = { path: page.path, title: page.title, trail: trailOf(page, site?.menu) }
  const context: Omit<BlockContext, 'first' | 'details' | 'placement'> = {
    market,
    text,
    apiUrl: apiUrl(),
    turnstileKey: turnstileKey(),
    site: { whatsapp: site?.contact.whatsapp, email: site?.contact.email, social: site?.social ?? [] },
    page: {
      template: page.template,
      path: page.path,
      kind,
      trail: crumbs.trail,
      title: page.title,
      category: page.category,
      publishedAt: page.publishedAt,
      pagination: page.pagination,
      facts: factsOf(page.components),
      departure: departureOf(page),
      overview: overviewOf(page),
      otherMap: page.components.some(component => component.type === 'map'),
    },
  }
  const h1 = startsWithHero ? page.components[0].id : undefined

  return (
    <article className={`page page--${kind}${startsWithHero ? ' page--with-hero' : ''}`}>
      {!startsWithHero && (
        <header className="page__header wrap">
          <Breadcrumbs page={crumbs} text={text} />
          <h1>{page.title}</h1>
          {page.excerpt && <p>{page.excerpt}</p>}
        </header>
      )}

      <div className="page__full">
        {underHero ? (
          <>
            <Blocks components={layout.top.slice(0, 1)} h1={h1} context={{ ...context, placement: 'full' }} />
            <div className="page__crumbs wrap">
              <Breadcrumbs page={crumbs} text={text} />
            </div>
            <Blocks components={layout.top.slice(1)} context={{ ...context, placement: 'full' }} />
          </>
        ) : (
          <Blocks components={layout.top} h1={h1} context={{ ...context, placement: 'full' }} />
        )}
      </div>

      {columns ? (
        <div className="page__columns wrap">
          <div className="page__main">
            {startsWithHero && <Breadcrumbs page={crumbs} text={text} />}
            {kind === 'article' && <Byline page={page} text={text} locale={market.locale} />}
            {kind === 'tour' && <SectionTabs anchors={anchorsOf(layout.main)} text={text} />}
            {kind === 'article' && <Contents headings={contentsOf(layout.main)} text={text} />}
            <Blocks components={layout.main} context={{ ...context, placement: 'column' }} />
            <Topics page={page} text={text} />
          </div>
          <aside className="page__aside">
            <Blocks components={layout.aside} context={{ ...context, placement: 'aside' }} />
          </aside>
        </div>
      ) : null}

      <div className="page__full">
        <Blocks components={layout.bottom} context={{ ...context, placement: 'full' }} />
      </div>

      {page.template === 'claims' && (
        <section className="wrap page__claims">
          {context.apiUrl ? (
            <ClaimForm
              apiUrl={context.apiUrl}
              turnstileKey={context.turnstileKey}
              siteId={market.siteId}
              locale={market.locale}
              provider={{
                name: site?.legalName ?? site?.name ?? '',
                taxId: site?.taxId,
                address: site?.contact.address,
              }}
              text={text}
            />
          ) : (
            <p>{text.claimUnavailable}</p>
          )}
        </section>
      )}

      {page.pagination && <Pagination page={page} text={text} />}
      {page.components.length === 0 && page.template !== 'claims' && <p className="wrap page__empty">{text.empty}</p>}
    </article>
  )
}
