import type { PageCard } from '../../../../packages/contracts/content.ts'
import { longDate, price, type Messages } from '../lib/messages'
import { href, type Market } from '../lib/sites'
import { Picture } from './picture'

/** Tarjeta de un tour o de un artículo. El título es el único enlace; su ::after cubre la tarjeta entera. */
export function Card({ card, style, market, text }: { card: PageCard; style: 'tours' | 'posts'; market: Market; text: Messages }) {
  const facts = style === 'tours' ? card.facts : undefined
  return <li className="card">
    {card.image && <Picture image={card.image} className="card__image" />}
    <div className="card__body">
      {style === 'posts' && card.publishedAt && <time className="card__meta" dateTime={card.publishedAt}>{longDate(card.publishedAt, market.locale)}</time>}
      <h3 className="card__title"><a href={href(market, card.path)}>{card.title}</a></h3>
      {facts?.route ? <p className="card__text">{facts.route}</p> : card.excerpt && <p className="card__text">{card.excerpt}</p>}
      {facts && <p className="card__facts">
        <span>{facts.days ? `${facts.days} ${facts.days === 1 ? text.day : text.days}` : ''}{facts.difficulty ? ` · ${facts.difficulty}` : ''}</span>
        {facts.priceFrom && <strong>{text.from} {price(facts.priceFrom, facts.currency, market.locale)}</strong>}
      </p>}
    </div>
  </li>
}
