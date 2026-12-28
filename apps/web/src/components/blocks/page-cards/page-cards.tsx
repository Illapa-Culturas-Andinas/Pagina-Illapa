import { resolved } from '../../../lib/image'
import { Breadcrumbs } from '../../page/breadcrumbs'
import { Action } from '../../ui/action'
import { Carousel } from '../../ui/carousel'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import { PostCard, TourCard } from './card'
import { Journal } from './journal'
import { TourFilter } from './tour-filter'
import './page-cards.css'

/**
 * Tarjetas de otras páginas del sitio: tours o artículos, en cuadrícula o en carrusel. En un
 * listado de categoría, los tours se pueden buscar y filtrar.
 */
export const PageCards: Block<'page-cards'> = ({ data, context }) => {
  const { market, text } = context
  const Card = data.style === 'tours' ? TourCard : PostCard
  const cards = data.items.map(card => (
    <Card key={card.path} card={card} market={market} text={text} badge={data.badge} />
  ))
  const filterable = context.page.template === 'category' && data.style === 'tours'
  const journal = context.page.kind === 'journal' && data.style === 'posts'
  if (journal) {
    return (
      <Journal
        items={data.items}
        page={context.page.pagination?.page ?? 1}
        totalPages={context.page.pagination?.totalPages ?? 1}
        current={context.page}
        site={context.site}
        market={market}
        text={text}
      />
    )
  }
  return (
    <Section name="page-cards" title={data} lead={data.text} align={alignOf(context)}>
      {filterable ? (
        // Los datos pasan a un componente de cliente: las imágenes van con su dirección completa.
        <TourFilter
          cards={data.items.map(card => ({ ...card, image: resolved(card.image) }))}
          market={market}
          text={text}
          crumbs={<Breadcrumbs page={context.page} text={text} />}
        />
      ) : data.layout === 'carousel' ? (
        <Carousel
          labels={{ previous: text.previous, next: text.next }}
          className={`cards-carousel cards--${data.style}`}
        >
          {cards}
        </Carousel>
      ) : (
        <ul className={`cards cards--${data.style}`}>{cards}</ul>
      )}
      {data.more && (
        <p className="section-more">
          <Action link={data.more} variant="outline" arrow />
        </p>
      )}
    </Section>
  )
}
