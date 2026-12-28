import { price } from '../../../lib/messages'
import { InquiryForm } from '../../forms/inquiry-form'
import { Picture } from '../../ui/picture'
import type { Block, BlockContext } from '../types'
import './contact.css'

/**
 * Cómo se envía la consulta: con la API, se guarda y el equipo la lee en el CMS; sin ella,
 * un formulario nativo abre WhatsApp con el mensaje escrito; y si tampoco, se escribe por correo.
 */
function ContactForm({ id, context }: { id: string; context: BlockContext }) {
  const { text, site, apiUrl, market, page } = context
  if (apiUrl)
    return (
      <InquiryForm
        apiUrl={apiUrl}
        siteId={market.siteId}
        source={{ path: page.path, title: page.title.slice(0, 300), tour: page.kind === 'tour' }}
        whatsapp={site.whatsapp}
        text={text}
      />
    )
  if (site.whatsapp) {
    return (
      <form className="inquiry-form" action={`https://wa.me/${site.whatsapp}`} method="get" target="_blank">
        <div className="field">
          <label htmlFor={`message-${id}`}>{text.message}</label>
          <textarea id={`message-${id}`} name="text" rows={4} required aria-describedby={`hint-${id}`} />
          <p id={`hint-${id}`} className="inquiry-form__hint">
            {text.messageHint}
          </p>
        </div>
        <button className="button button--solid button--block button--upper" type="submit">
          {text.send}
        </button>
      </form>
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
        <ContactForm id={data.id} context={context} />
      </div>
    </section>
  )
}
