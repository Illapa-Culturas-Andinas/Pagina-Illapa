import type { PageCard } from '@platform/contracts/content'
import { dayCount, nightCount, price, type Messages } from '../../../lib/messages'
import { hrefOf, type Market } from '../../../lib/site'
import { Icon } from '../../ui/icon'
import { Picture } from '../../ui/picture'

type Props = { card: PageCard; market: Market; text: Messages; badge?: string }

/**
 * Tarjeta de un tour: foto con la duración, categoría, título, recorrido, resumen y, al pie,
 * el precio y el acceso al detalle. El título es el único enlace; su `::after` cubre la
 * tarjeta entera, así que toda ella se puede pulsar.
 */
export function TourCard({ card, market, text, badge }: Props) {
  const facts = card.facts
  const duration = [facts?.days && dayCount(facts.days, text), facts?.nights && nightCount(facts.nights, text)]
    .filter(Boolean)
    .join(' / ')
  return (
    <li className="card card--tour">
      <div className="card__media">
        {card.image && <Picture image={card.image} />}
        {duration && <span className="card__duration">{duration}</span>}
        {badge && <span className="card__badge">{badge}</span>}
      </div>
      <div className="card__body">
        {card.category && <p className="card__kicker">{card.category}</p>}
        <h3 className="card__title">
          <a href={hrefOf(card.path)}>{card.title}</a>
        </h3>
        {facts?.route && <p className="card__route">{facts.route}</p>}
        {card.excerpt && <p className="card__excerpt">{card.excerpt}</p>}
        <p className="card__foot">
          {facts?.priceFrom ? (
            <span className="card__price">
              {text.from} <strong>{price(facts.priceFrom, facts.currency, market.locale)}</strong>
            </span>
          ) : null}
          <span className="card__more" aria-hidden="true">
            {text.details}
            <Icon name="arrow-up-right" />
          </span>
        </p>
      </div>
    </li>
  )
}

/** Tarjeta de un artículo: foto, título, resumen y «leer más». */
export function PostCard({ card, text }: Props) {
  return (
    <li className="card card--post">
      <div className="card__media">{card.image && <Picture image={card.image} />}</div>
      <div className="card__body">
        <h3 className="card__title">
          <a href={hrefOf(card.path)}>{card.title}</a>
        </h3>
        {card.excerpt && <p className="card__excerpt">{card.excerpt}</p>}
        <span className="card__more" aria-hidden="true">
          {text.read}
          <Icon name="arrow-up-right" />
        </span>
      </div>
    </li>
  )
}
