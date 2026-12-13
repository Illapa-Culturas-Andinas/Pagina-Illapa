import type { ReactNode } from 'react'
import type { Component, ComponentOf, ComponentType, Link as LinkData, PageCard, TourFacts } from '../../../../packages/contracts/content.ts'
import { longDate, price, type Messages } from '../lib/messages'
import { href, isExternal, type Market } from '../lib/sites'
import { Picture } from './picture'
import { RichText } from './rich-text'

/**
 * Un componente de presentación por cada tipo del catálogo del CMS. El CMS decide qué
 * componentes lleva la página, en qué orden y con qué datos; aquí solo se decide cómo
 * se ven. Añadir un tipo = añadirlo al contrato, al catálogo del CMS y a este registro.
 */
export type BlockContext = { market: Market; text: Messages; site: { whatsapp?: string; email?: string }; first: boolean }
type Block<T extends ComponentType> = (props: { data: ComponentOf<T>; context: BlockContext }) => ReactNode

function Action({ link, market, variant = 'solid' }: { link: LinkData; market: Market; variant?: 'solid' | 'ghost' | 'text' }) {
  return <a className={`button button--${variant}`} href={href(market, link.url)} {...(isExternal(link.url) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{link.label}</a>
}
const Heading = ({ children }: { children?: string }) => children ? <h2 className="section__title">{children}</h2> : null

function FactsList({ facts, context }: { facts: TourFacts; context: BlockContext }) {
  const { text, market } = context
  const rows: [string, string | undefined][] = [
    [text.duration, facts.days ? `${facts.days} ${facts.days === 1 ? text.day : text.days}${facts.nights ? ` / ${facts.nights} ${text.nights}` : ''}` : undefined],
    [text.price, facts.priceFrom ? `${text.from} ${price(facts.priceFrom, facts.currency, market.locale)} ${text.perPerson}` : undefined],
    [text.group, facts.groupSize], [text.altitude, facts.maxAltitude], [text.difficulty, facts.difficulty],
  ]
  return <dl className="facts">{rows.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}

function Card({ card, style, context }: { card: PageCard; style: 'tours' | 'posts'; context: BlockContext }) {
  const { text, market } = context
  const facts = style === 'tours' ? card.facts : undefined
  return <li className="card">
    {card.image && <Picture image={card.image} className="card__image" />}
    <div className="card__body">
      {style === 'posts' && card.publishedAt && <time className="card__meta" dateTime={card.publishedAt}>{longDate(card.publishedAt, market.locale)}</time>}
      {/* El título es el único enlace; su ::after cubre la tarjeta entera. */}
      <h3 className="card__title"><a href={href(market, card.path)}>{card.title}</a></h3>
      {facts?.route ? <p className="card__text">{facts.route}</p> : card.excerpt && <p className="card__text">{card.excerpt}</p>}
      {facts && <p className="card__facts">
        {facts.days && <span>{facts.days} {facts.days === 1 ? text.day : text.days}</span>}
        {facts.priceFrom && <strong>{text.from} {price(facts.priceFrom, facts.currency, market.locale)}</strong>}
      </p>}
    </div>
  </li>
}

const Hero: Block<'hero'> = ({ data, context }) => {
  const Title = context.first ? 'h1' : 'h2'
  return <section className={`hero${data.image ? ' hero--image' : ''}`}>
    {data.image && <Picture image={data.image} priority={context.first} className="hero__image" />}
    <div className="hero__content wrap">
      <Title className="hero__title">{data.heading}</Title>
      {data.text && <p className="hero__text">{data.text}</p>}
      {data.buttons.length > 0 && <p className="hero__actions">{data.buttons.map((button, index) => <Action key={index} link={button} market={context.market} variant={index ? 'ghost' : 'solid'} />)}</p>}
    </div>
  </section>
}

const Text: Block<'rich-text'> = ({ data, context }) => <section className="section section--narrow wrap">
  <Heading>{data.heading}</Heading><RichText nodes={data.body} market={context.market} />
</section>

const Stats: Block<'stats'> = ({ data }) => <section className="section wrap">
  <Heading>{data.heading}</Heading>
  <dl className="stats">{data.items.map((item, index) => <div key={index}><dt>{item.label}</dt><dd>{item.value}</dd>{item.text && <dd className="stats__text">{item.text}</dd>}</div>)}</dl>
</section>

const Logos: Block<'logos'> = ({ data }) => <section className="section section--tight wrap">
  <Heading>{data.heading}</Heading>
  <ul className="logos">{data.items.map((item, index) => <li key={index}>{item.image ? <Picture image={{ ...item.image, alt: item.name }} /> : item.name}</li>)}</ul>
</section>

const Features: Block<'features'> = ({ data, context }) => <section className="section wrap">
  <Heading>{data.heading}</Heading>
  {data.text && <p className="section__lead">{data.text}</p>}
  <ul className={`features${data.items.some(item => item.image) ? '' : ' features--plain'}`}>{data.items.map((item, index) => <li key={index}>
    {item.image && <Picture image={item.image} />}
    <h3>{item.title}</h3>
    {item.text && <p>{item.text}</p>}
    {item.link && <Action link={item.link} market={context.market} variant="text" />}
  </li>)}</ul>
</section>

const PageCards: Block<'page-cards'> = ({ data, context }) => <section className="section wrap">
  <div className="section__head">
    <div><Heading>{data.heading}</Heading>{data.text && <p className="section__lead">{data.text}</p>}</div>
    {data.more && <Action link={data.more} market={context.market} variant="text" />}
  </div>
  <ul className="cards">{data.items.map(card => <Card key={card.path} card={card} style={data.style} context={context} />)}</ul>
</section>

const Cta: Block<'cta'> = ({ data, context }) => <section className={`cta${data.image ? ' cta--image' : ''}`}>
  {data.image && <Picture image={data.image} className="cta__image" />}
  <div className="cta__content wrap">
    <h2>{data.heading}</h2>
    {data.text && <p>{data.text}</p>}
    {data.button && <Action link={data.button} market={context.market} />}
  </div>
</section>

const Facts: Block<'tour-facts'> = ({ data, context }) => <section className="section section--tight wrap">
  <FactsList facts={data} context={context} />
  {data.route && <p className="route"><span>{context.text.route}</span> {data.route}</p>}
</section>

const List: Block<'list'> = ({ data }) => <section className="section section--narrow wrap">
  <Heading>{data.heading}</Heading>
  <ul className="pills">{data.items.map((item, index) => <li key={index}>{item}</li>)}</ul>
</section>

const Itinerary: Block<'itinerary'> = ({ data, context }) => <section className="section wrap" id="itinerary">
  <Heading>{data.heading}</Heading>
  {/* Los días son una secuencia real: lista ordenada con su línea de tiempo. */}
  <ol className="itinerary">{data.days.map((day, index) => <li key={index}>
    <h3>{day.title}</h3>
    {day.description && <p>{day.description}</p>}
    {(day.meals || day.accommodation || day.altitude) && <dl className="itinerary__facts">
      {day.meals && <div><dt>{context.text.meals}</dt><dd>{day.meals}</dd></div>}
      {day.accommodation && <div><dt>{context.text.stay}</dt><dd>{day.accommodation}</dd></div>}
      {day.altitude && <div><dt>{context.text.altitude}</dt><dd>{day.altitude}</dd></div>}
    </dl>}
    {day.images.length > 0 && <ul className="itinerary__images">{day.images.map((image, position) => <li key={position}><Picture image={image} /></li>)}</ul>}
  </li>)}</ol>
</section>

const Includes: Block<'includes'> = ({ data, context }) => <section className="section wrap">
  <Heading>{data.heading}</Heading>
  <div className="includes">
    {data.included.length > 0 && <div><h3>{context.text.included}</h3><ul className="checks checks--yes">{data.included.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
    {data.excluded.length > 0 && <div><h3>{context.text.excluded}</h3><ul className="checks checks--no">{data.excluded.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
  </div>
</section>

const Gallery: Block<'gallery'> = ({ data }) => <section className="section wrap">
  <Heading>{data.heading}</Heading>
  <ul className="gallery">{data.images.map((image, index) => <li key={index}><Picture image={image} /></li>)}</ul>
</section>

const Faq: Block<'faq'> = ({ data }) => <section className="section section--narrow wrap">
  <Heading>{data.heading}</Heading>
  {/* `name` común: abrir una pregunta cierra la anterior, sin JavaScript. */}
  <div className="faq">{data.items.map((item, index) => <details key={index} name={`faq-${data.id}`}>
    <summary>{item.question}</summary><p>{item.answer}</p>
  </details>)}</div>
</section>

const ImageBlock: Block<'image'> = ({ data }) => data.image ? <figure className="figure wrap">
  <Picture image={data.image} />{data.caption && <figcaption>{data.caption}</figcaption>}
</figure> : null

const Contact: Block<'contact'> = ({ data, context }) => {
  const { text, site } = context
  return <section className="section wrap" id="contact">
    <div className="contact">
      <div className="contact__intro">
        <Heading>{data.heading ?? text.contact}</Heading>
        {data.text && <p>{data.text}</p>}
        {data.advisorName && <p className="contact__advisor">
          {data.advisorImage && <Picture image={data.advisorImage} />}
          <span><strong>{data.advisorName}</strong>{data.advisorRole && <><br />{data.advisorRole}</>}</span>
        </p>}
      </div>
      {/* Formulario nativo: abre WhatsApp con el mensaje escrito. No guarda datos en ningún servidor. */}
      {site.whatsapp ? <form className="contact__form" action={`https://wa.me/${site.whatsapp}`} method="get" target="_blank">
        <label htmlFor={`message-${data.id}`}>{text.message}</label>
        <textarea id={`message-${data.id}`} name="text" rows={5} required aria-describedby={`hint-${data.id}`} />
        <p id={`hint-${data.id}`} className="contact__hint">{text.messageHint}</p>
        <button className="button button--solid" type="submit">{text.send}</button>
      </form> : site.email && <p><a className="button button--solid" href={`mailto:${site.email}`}>{text.writeEmail}</a></p>}
    </div>
  </section>
}

const registry: { [T in ComponentType]: Block<T> } = {
  hero: Hero, 'rich-text': Text, stats: Stats, logos: Logos, features: Features, 'page-cards': PageCards, cta: Cta, 'tour-facts': Facts,
  list: List, itinerary: Itinerary, includes: Includes, gallery: Gallery, faq: Faq, image: ImageBlock, contact: Contact,
}

export function Blocks({ components, context }: { components: Component[]; context: Omit<BlockContext, 'first'> }) {
  return <>{components.map((component, index) => {
    const Render = registry[component.type] as Block<ComponentType> | undefined
    // Un tipo que esta versión de la web aún no conoce se omite, no rompe la página.
    return Render ? <Render key={component.id} data={component} context={{ ...context, first: index === 0 }} /> : null
  })}</>
}
