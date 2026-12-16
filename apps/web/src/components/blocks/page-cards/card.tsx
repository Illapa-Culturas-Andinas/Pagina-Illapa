import type { PageCard } from '../../../../../../packages/contracts/content.ts'
import { dayCount, nightCount, price, type Messages } from '../../../lib/messages'
import type { Market } from '../../../lib/site'
import { Icon } from '../../ui/icon'
import { Picture } from '../../ui/picture'

type Props = { card: PageCard; market: Market; text: Messages; badge?: string }

/**
 * Tarjeta de un tour: foto con el precio, recorrido, noches, duración y grupo. El título es
 * el único enlace; su `::after` cubre la tarjeta entera, así que toda ella se puede pulsar.
 */
export function TourCard({ card, market, text, badge }: Props) {
  const facts = card.facts
  return (
    <li className="card card--tour">
      <div className="card__media">
        {card.image && <Picture image={card.image} />}
        {(badge ?? card.category) && <span className="card__badge">{badge ?? card.category}</span>}
        {facts?.priceFrom && (
          <p className="card__price">
            {text.from}
            <strong>{price(facts.priceFrom, facts.currency, market.locale)}</strong>
          </p>
        )}
      </div>
      <div className="card__body">
        <h3 className="card__title">
          <a href={card.path}>{card.title}</a>
        </h3>
        <ul className="card__facts">
          {facts?.route && (
            <li>
              <Icon name="pin" />
              {facts.route}
            </li>
          )}
          {facts?.nights ? (
            <li>
              <Icon name="bed" />
              {nightCount(facts.nights, text)}
            </li>
          ) : null}
        </ul>
        {(facts?.days || facts?.groupSize) && (
          <p className="card__meta">
            {facts.days && (
              <span>
                <Icon name="calendar" />
                {dayCount(facts.days, text)}
              </span>
            )}
            {facts.groupSize && (
              <span>
                <Icon name="travelers" />
                {facts.groupSize}
              </span>
            )}
          </p>
        )}
        <span className="button button--solid button--block" aria-hidden="true">
          {text.details}
          <Icon name="arrow" />
        </span>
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
          <a href={card.path}>{card.title}</a>
        </h3>
        {card.excerpt && <p className="card__excerpt">{card.excerpt}</p>}
        <span className="button button--green" aria-hidden="true">
          {text.read}
        </span>
      </div>
    </li>
  )
}
