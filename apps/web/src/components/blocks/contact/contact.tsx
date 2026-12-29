import { price } from '../../../lib/messages'
import { QuoteForm } from '../../forms/quote-form'
import { Picture } from '../../ui/picture'
import type { Block, BlockContext } from '../types'
import './contact.css'

/** La solicitud va a la API o, sin ella, a WhatsApp; si no hay ninguno de los dos, se escribe por correo. */
function ContactForm({ context }: { context: BlockContext }) {
  const { text, site, apiUrl, turnstileKey, market, page } = context
  if (apiUrl || site.whatsapp) {
    return (
      <QuoteForm
        apiUrl={apiUrl}
        turnstileKey={turnstileKey}
        whatsapp={site.whatsapp}
        market={market}
        source={{ path: page.path, title: page.title.slice(0, 300), tour: page.kind === 'tour' }}
        subject={page.title}
        isTour={page.kind === 'tour'}
        departure={page.departure}
        text={text}
      />
    )
  }
  if (!site.email) return null
  return (
    <a className="button button--solid button--block" href={`mailto:${site.email}`}>
      {text.writeEmail}
    </a>
  )
}

/**
 * Tarjeta de contacto con el asesor y el formulario. En un tour muestra además el nombre
 * del tour y su precio; en la barra lateral se queda fija mientras se lee la página.
 */
export const Contact: Block<'contact'> = ({ data, context }) => {
  const { text, page, market } = context
  const facts = page.kind === 'tour' ? page.facts : undefined
  return (
    <section className={`contact contact--${context.placement}`} id="contact">
      <div className="contact__card">
        {data.advisorName && (
          <p className="contact__advisor">
            {data.advisorImage && <Picture image={data.advisorImage} />}
            <strong>{data.advisorName}</strong>
            {data.advisorRole && <span>{data.advisorRole}</span>}
          </p>
        )}
        <h2 className="contact__title">
          {data.kicker && <span>{data.kicker} </span>}
          {data.heading ?? (facts ? page.title : text.contact)}
        </h2>
        {facts?.priceFrom && (
          <p className="contact__price">
            {text.from} <strong>{price(facts.priceFrom, facts.currency, market.locale)}</strong> {text.perPerson}
          </p>
        )}
        {data.text && <p className="contact__text">{data.text}</p>}
        <ContactForm context={context} />
      </div>
    </section>
  )
}
