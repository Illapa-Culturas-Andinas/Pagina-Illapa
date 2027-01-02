import type { Image, PageCard, PublicSite } from '@platform/contracts/content'
import { getPage } from '../../../lib/cms'
import { resolved, steady } from '../../../lib/image'
import { dayCount, price, type Messages } from '../../../lib/messages'
import { hrefOf, type Market } from '../../../lib/site'
import { SocialLinks } from '../../layout/social-links'
import { Breadcrumbs } from '../../page/breadcrumbs'
import { hasArticles } from '../../page/layout'
import { Action } from '../../ui/action'
import { Icon } from '../../ui/icon'
import { Picture } from '../../ui/picture'
import type { BlockContext } from '../types'
import { JournalList } from './journal-list'
import './journal.css'

const pageAt = async (path: string) => {
  const found = await getPage(path).catch(() => null)
  return found && 'page' in found ? found.page : undefined
}

/** Foto grande del artículo; la de su tarjeta es pequeña y solo sirve de reserva. */
async function largeImage(card: PageCard): Promise<Image | undefined> {
  const hero = (await pageAt(card.path))?.components.find(block => block.type === 'hero')
  return (hero?.type === 'hero' ? steady(hero.image) : undefined) ?? card.image
}

/** Lo que la portada del sitio destaca: sus tours, sus destinos y la foto de su llamada a la acción. Así la barra lateral se edita en un solo sitio. */
async function highlights() {
  const components = (await pageAt('/'))?.components ?? []
  const blocks = components.flatMap(block => (block.type === 'page-cards' ? [block] : []))
  const tours = blocks.find(block => block.style === 'tours')
  const places = blocks.find(block => block.style === 'posts' && !block.items.some(item => hasArticles(item.path)))
  const cta = components.find(block => block.type === 'cta')
  return {
    tours: tours?.items.slice(0, 4) ?? [],
    allTours: tours?.more,
    places: places?.items.slice(0, 4) ?? [],
    talkImage: cta?.type === 'cta' ? steady(cta.image) : undefined,
  }
}

type Props = {
  items: PageCard[]
  page: number
  totalPages: number
  current: BlockContext['page']
  site: { whatsapp?: string; social: PublicSite['social'] }
  market: Market
  text: Messages
}

/** Listado del blog: los artículos en la columna principal y, al lado, tours, destinos y contacto. */
export async function Journal({ items, page, totalPages, current, site, market, text }: Props) {
  const [cover, { tours, allTours, places, talkImage }] = await Promise.all([
    page === 1 && items.length ? largeImage(items[0]) : undefined,
    highlights(),
  ])
  // La lista es un componente de cliente: las imágenes van con su dirección completa.
  const cards = items.map((card, index) => ({ ...card, image: resolved((!index && cover) || card.image) }))
  return (
    <section className="journal wrap">
      <Breadcrumbs page={current} text={text} />
      {/* El buscador solo ve los artículos de esta página: con varias páginas engañaría. */}
      <JournalList
        items={cards}
        firstPage={page === 1}
        searchable={totalPages === 1 && items.length > 1}
        pageTitle={current.title}
        market={market}
        text={text}
      />
      <aside className="page__aside journal__aside">
        {tours.length > 0 && (
          <div className="journal__box">
            <h2>{text.popularTours}</h2>
            <ul>
              {tours.map(tour => (
                <li key={tour.path}>
                  <a className="journal__tour" href={hrefOf(tour.path)}>
                    {tour.image && <Picture image={{ ...tour.image, alt: '' }} />}
                    <span>
                      <strong>{tour.title}</strong>
                      <small>
                        {tour.facts?.days ? <span>{dayCount(tour.facts.days, text)}</span> : null}
                        {tour.facts?.priceFrom ? (
                          <span className="journal__price">
                            {text.from} {price(tour.facts.priceFrom, tour.facts.currency, market.locale)}
                          </span>
                        ) : null}
                      </small>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            {allTours && (
              <a className="journal__all" href={hrefOf(allTours.url)}>
                {allTours.label}
                <Icon name="arrow" />
              </a>
            )}
          </div>
        )}
        {places.length > 0 && (
          <div className="journal__box">
            <h2>{text.destinations}</h2>
            <ul className="journal__places">
              {places.map(place => (
                <li key={place.path}>
                  <a className="journal__place" href={hrefOf(place.path)}>
                    {place.image && <Picture image={{ ...place.image, alt: '' }} />}
                    <span>{place.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {site.whatsapp && (
          <div className="journal__box journal__box--talk">
            {talkImage && <Picture image={{ ...talkImage, alt: '' }} />}
            <h2>{text.talk}</h2>
            <p>{text.whatsappHelp}</p>
            <Action link={{ label: text.whatsapp, url: `https://wa.me/${site.whatsapp}` }} arrow />
          </div>
        )}
        {site.social.length > 0 && (
          <div className="journal__box journal__box--social">
            <h2>{text.follow}</h2>
            <SocialLinks social={site.social} label={text.follow} />
          </div>
        )}
      </aside>
    </section>
  )
}
