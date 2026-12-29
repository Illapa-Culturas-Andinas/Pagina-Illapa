'use client'
import { useState } from 'react'
import type { PageCard } from '@platform/contracts/content'
import { fold } from '../../../lib/fold'
import { longDate, type Messages } from '../../../lib/messages'
import { hrefOf, type Market } from '../../../lib/site'
import { Icon } from '../../ui/icon'
import { Picture } from '../../ui/picture'

type Shared = { pageTitle: string; market: Market; text: Messages }

/** Un artículo del listado. El título es el único enlace; su `::after` cubre toda la tarjeta. */
function Story({ card, latest, pageTitle, market, text }: Shared & { card: PageCard; latest: boolean }) {
  return (
    <li className={`story${latest ? ' story--latest' : ''}`}>
      {card.image && (
        <div className="story__media">
          <Picture image={card.image} priority={latest} />
          {latest && <span className="story__flag">{text.latestArticle}</span>}
        </div>
      )}
      <div className="story__body">
        <p className="story__meta">
          {/* La categoría solo aporta si no es la del propio listado. */}
          {card.category && card.category !== pageTitle && <span>{card.category}</span>}
          {card.publishedAt && <time dateTime={card.publishedAt}>{longDate(card.publishedAt, market.locale)}</time>}
        </p>
        <h2 className="story__title">
          <a href={hrefOf(card.path)}>{card.title}</a>
        </h2>
        {card.excerpt && <p className="story__excerpt">{card.excerpt}</p>}
        <span className="story__more" aria-hidden="true">
          {text.read}
          <Icon name="arrow-up-right" />
        </span>
      </div>
    </li>
  )
}

/** Artículos del blog, con buscador. `firstPage`: el primero es el más reciente y va en grande. */
export function JournalList({
  items,
  firstPage,
  searchable,
  ...shared
}: Shared & { items: PageCard[]; firstPage: boolean; searchable: boolean }) {
  const { text } = shared
  const [query, setQuery] = useState('')
  const wanted = fold(query.trim())
  const shown = items.filter(card => fold(`${card.title} ${card.excerpt ?? ''}`).includes(wanted))
  return (
    <div className="journal__main">
      {searchable && (
        <form className="journal__search" role="search" onSubmit={event => event.preventDefault()}>
          <Icon name="search" />
          <input
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={text.searchArticles}
            aria-label={text.searchArticles}
          />
        </form>
      )}
      <p className={shown.length ? 'visually-hidden' : 'journal__empty'} role="status">
        {shown.length ? '' : text.noArticles}
      </p>
      <ul className="journal__list">
        {shown.map((card, index) => (
          <Story key={card.path} card={card} latest={firstPage && !wanted && index === 0} {...shared} />
        ))}
      </ul>
    </div>
  )
}
