import type { ReactNode } from 'react'
import type { Component, ComponentOf, ComponentType, Link as LinkData, TourFacts } from '../../../../packages/contracts/content.ts'
import { resolved } from '../lib/image'
import { price, type Messages } from '../lib/messages'
import { isExternal, type Market } from '../lib/site'
import { Card } from './card'
import { InquiryForm } from './inquiry-form'
import { Picture } from './picture'
import { RichText } from './rich-text'
import { TourFilter } from './tour-filter'

/**
 * Un componente de presentación por cada tipo del catálogo del CMS. El CMS decide qué
 * componentes lleva la página, en qué orden y con qué datos; aquí solo se decide cómo
 * se ven. Añadir un tipo = añadirlo al contrato, al catálogo del CMS y a este registro.
 */
export type BlockContext = {
  market: Market; text: Messages; first: boolean
  site: { whatsapp?: string; email?: string }
  /** Origen público de la API de consultas; sin él, el contacto va por WhatsApp. */
  apiUrl?: string
  /** La página es un listado de categoría: sus tarjetas de tours se pueden buscar y filtrar. */
  listing: boolean
}
type Block<T extends ComponentType> = (props: { data: ComponentOf<T>; context: BlockContext }) => ReactNode

function Action({ link, variant = 'solid' }: { link: LinkData; variant?: 'solid' | 'ghost' | 'text' }) {
  return <a className={`button button--${variant}`} href={link.url} {...(isExternal(link.url) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{link.label}</a>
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

const Hero: Block<'hero'> = ({ data, context }) => {
  const Title = context.first ? 'h1' : 'h2'
  return <section className={`hero${data.image ? ' hero--image' : ''}`}>
    {data.image && <Picture image={data.image} priority={context.first} className="hero__image" />}
    <div className="hero__content wrap">
      <Title className="hero__title">{data.heading}</Title>
      {data.text && <p className="hero__text">{data.text}</p>}
      {data.buttons.length > 0 && <p className="hero__actions">{data.buttons.map((button, index) => <Action key={index} link={button} variant={index ? 'ghost' : 'solid'} />)}</p>}
    </div>
  </section>
}

const Text: Block<'rich-text'> = ({ data }) => <section className="section section--narrow wrap">
  <Heading>{data.heading}</Heading><RichText nodes={data.body} />
</section>

const Stats: Block<'stats'> = ({ data }) => <section className="section wrap">
  <Heading>{data.heading}</Heading>
  <dl className="stats">{data.items.map((item, index) => <div key={index}><dt>{item.label}</dt><dd>{item.value}</dd>{item.text && <dd className="stats__text">{item.text}</dd>}</div>)}</dl>
</section>

const Logos: Block<'logos'> = ({ data }) => <section className="section section--tight wrap">
  <Heading>{data.heading}</Heading>
  <ul className="logos">{data.items.map((item, index) => <li key={index}>{item.image ? <Picture image={{ ...item.image, alt: item.name }} /> : item.name}</li>)}</ul>
</section>

const Features: Block<'features'> = ({ data }) => <section className="section wrap">
  <Heading>{data.heading}</Heading>
  {data.text && <p className="section__lead">{data.text}</p>}
  <ul className={`features${data.items.some(item => item.image) ? '' : ' features--plain'}`}>{data.items.map((item, index) => <li key={index}>
    {item.image && <Picture image={item.image} />}
    <h3>{item.title}</h3>
    {item.text && <p>{item.text}</p>}
    {item.link && <Action link={item.link} variant="text" />}
  </li>)}</ul>
</section>

const PageCards: Block<'page-cards'> = ({ data, context }) => <section className="section wrap">
  <div className="section__head">
    <div><Heading>{data.heading}</Heading>{data.text && <p className="section__lead">{data.text}</p>}</div>
    {data.more && <Action link={data.more} variant="text" />}
  </div>
  {context.listing && data.style === 'tours'
    // Los datos pasan a un componente de cliente: las imágenes van con su dirección completa.
    ? <TourFilter cards={data.items.map(card => ({ ...card, image: resolved(card.image) }))} market={context.market} text={context.text} />
    : <ul className="cards">{data.items.map(card => <Card key={card.path} card={card} style={data.style} market={context.market} text={context.text} />)}</ul>}
</section>

const Cta: Block<'cta'> = ({ data }) => <section className={`cta${data.image ? ' cta--image' : ''}`}>
  {data.image && <Picture image={data.image} className="cta__image" />}
  <div className="cta__content wrap">
    <h2>{data.heading}</h2>
    {data.text && <p>{data.text}</p>}
    {data.button && <Action link={data.button} />}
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
      {/* Con la API de consultas, la consulta se guarda y el equipo la lee en el CMS. Sin ella, un
          formulario nativo abre WhatsApp con el mensaje escrito. */}
      {context.apiUrl ? <InquiryForm apiUrl={context.apiUrl} siteId={context.market.siteId} whatsapp={site.whatsapp} text={text} /> : site.whatsapp ? <form className="contact__form" action={`https://wa.me/${site.whatsapp}`} method="get" target="_blank">
        <label htmlFor={`message-${data.id}`}>{text.message}</label>
        <textarea id={`message-${data.id}`} name="text" rows={5} required aria-describedby={`hint-${data.id}`} />
        <p id={`hint-${data.id}`} className="contact__hint">{text.messageHint}</p>
        <button className="button button--solid" type="submit">{text.send}</button>
      </form> : site.email && <p><a className="button button--solid" href={`mailto:${site.email}`}>{text.writeEmail}</a></p>}
    </div>
  </section>
}

const Testimonials: Block<'testimonials'> = ({ data, context }) => <section className="section wrap">
  <Heading>{data.heading}</Heading>
  <ul className="testimonials">{data.items.map((item, index) => <li key={index}>
    <figure>
      {item.rating && <p className="testimonials__rating" aria-label={`${item.rating} ${context.text.rating}`}>{'★'.repeat(item.rating)}<span aria-hidden="true">{'★'.repeat(5 - item.rating)}</span></p>}
      <blockquote>{item.quote}</blockquote>
      <figcaption>{item.image && <Picture image={item.image} />}<span><strong>{item.author}</strong>{item.origin && <><br />{item.origin}</>}</span></figcaption>
    </figure>
  </li>)}</ul>
</section>

const Pricing: Block<'pricing'> = ({ data, context }) => <section className="section section--narrow wrap" id="prices">
  <Heading>{data.heading}</Heading>
  {data.text && <p className="section__lead">{data.text}</p>}
  <table className="pricing">
    <thead><tr><th scope="col">{context.text.group}</th><th scope="col">{context.text.priceFor}</th></tr></thead>
    <tbody>{data.rows.map((row, index) => <tr key={index}>
      <th scope="row">{row.label}{row.note && <small>{row.note}</small>}</th><td>{price(row.price, data.currency, context.market.locale)}</td>
    </tr>)}</tbody>
  </table>
  {data.button && <p className="pricing__action"><Action link={data.button} /></p>}
</section>

const MapBlock: Block<'map'> = ({ data, context }) => {
  // Mapa de OpenStreetMap: un marco con el lugar marcado; no carga guiones de terceros.
  const span = 360 / 2 ** data.zoom, { latitude: lat, longitude: lon } = data
  const box = [lon - span, lat - span / 2, lon + span, lat + span / 2].map(value => value.toFixed(5)).join(',')
  return <section className="section wrap">
    <Heading>{data.heading}</Heading>
    {data.text && <p className="section__lead">{data.text}</p>}
    <div className="map">
      <iframe title={data.label ?? data.heading ?? context.text.map} loading="lazy" referrerPolicy="no-referrer" src={`https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${lat},${lon}`} />
      <a className="button button--text" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=${data.zoom}/${lat}/${lon}`} target="_blank" rel="noopener noreferrer">{context.text.map}{data.label ? `: ${data.label}` : ''}</a>
    </div>
  </section>
}

const Video: Block<'video'> = ({ data }) => <section className="section wrap">
  <Heading>{data.heading}</Heading>
  <div className="video">
    <iframe title={data.title} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture"
      src={data.provider === 'youtube' ? `https://www.youtube-nocookie.com/embed/${data.videoId}` : `https://player.vimeo.com/video/${data.videoId}`} />
  </div>
</section>

const Table: Block<'table'> = ({ data }) => <section className="section wrap">
  <Heading>{data.heading}</Heading>
  {/* En pantallas estrechas la tabla se desplaza dentro de su marco, sin romper la página. */}
  <div className="table" role="region" tabIndex={0} aria-label={data.caption ?? data.heading}>
    <table>
      {data.caption && <caption>{data.caption}</caption>}
      <thead><tr>{data.columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead>
      <tbody>{data.rows.map((row, index) => <tr key={index}>{row.map((cell, position) => position === 0 ? <th key={position} scope="row">{cell}</th> : <td key={position}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>
</section>

const DataList: Block<'data-list'> = ({ data }) => <section className="section section--narrow wrap">
  <Heading>{data.heading}</Heading>
  <dl className="data-list">{data.items.map((item, index) => <div key={index}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>
</section>

const registry: { [T in ComponentType]: Block<T> } = {
  hero: Hero, 'rich-text': Text, stats: Stats, logos: Logos, features: Features, 'page-cards': PageCards, cta: Cta, 'tour-facts': Facts,
  list: List, itinerary: Itinerary, includes: Includes, gallery: Gallery, faq: Faq, image: ImageBlock, contact: Contact,
  testimonials: Testimonials, pricing: Pricing, map: MapBlock, video: Video, table: Table, 'data-list': DataList,
}

export function Blocks({ components, context }: { components: Component[]; context: Omit<BlockContext, 'first'> }) {
  return <>{components.map((component, index) => {
    const Render = registry[component.type] as Block<ComponentType> | undefined
    // Un tipo que esta versión de la web aún no conoce se omite, no rompe la página.
    return Render ? <Render key={component.id} data={component} context={{ ...context, first: index === 0 }} /> : null
  })}</>
}
