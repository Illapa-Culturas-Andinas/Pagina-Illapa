import { price } from '../../../lib/messages'
import { Action } from '../../ui/action'
import { Icon } from '../../ui/icon'
import { Picture } from '../../ui/picture'
import type { Block } from '../types'
import './hero.css'
import { TripSearch } from './trip-search'

/**
 * Portada de la página. Su aspecto depende de la plantilla: grande y a la izquierda en la
 * portada del sitio, con duración y precio en un tour, y con la categoría en un artículo.
 */
export const Hero: Block<'hero'> = ({ data, context }) => {
  const Title = context.first ? 'h1' : 'h2'
  const { page, text, market } = context
  const facts = page.kind === 'tour' ? page.facts : undefined
  // El listado del blog abre con la misma portada que los demás listados.
  const look = page.kind === 'journal' ? 'listing' : page.kind
  // En un tour no van botones: la reserva y el formulario ya acompañan toda la página.
  const buttons = page.kind === 'tour' ? [] : data.buttons
  const search = page.kind === 'home' && context.first && context.site.whatsapp
  return (
    <>
      <section className={`hero hero--${look}${data.image ? '' : ' hero--plain'}`}>
        {data.image && <Picture image={data.image} priority={context.first} sizes="100vw" className="hero__image" />}
        <div className="hero__content wrap">
          {page.kind === 'article' && page.category && (
            <p className="hero__tag">
              <Icon name="tag" />
              {page.category.title}
            </p>
          )}
          <Title className="hero__title">{data.heading}</Title>
          {data.text && <p className="hero__text">{data.text}</p>}
          {facts && (facts.days || facts.priceFrom) && (
            <p className="hero__facts">
              {facts.days && (
                <span>
                  <strong>{facts.days}</strong> {facts.days === 1 ? text.day : text.days}
                </span>
              )}
              {facts.priceFrom && (
                <span>
                  {text.startingFrom}: <strong>{price(facts.priceFrom, facts.currency, market.locale)}</strong>{' '}
                  {text.perPerson}
                </span>
              )}
            </p>
          )}
          {buttons.length > 0 && (
            <p className="hero__actions">
              {buttons.map((button, index) => (
                <Action key={index} link={button} variant={index ? 'ghost' : 'light'} arrow={!index} />
              ))}
            </p>
          )}
        </div>
      </section>
      {search && <TripSearch whatsapp={search} text={text} />}
    </>
  )
}
