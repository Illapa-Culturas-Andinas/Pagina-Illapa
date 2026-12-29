import { price } from '../../../lib/messages'
import { Action } from '../../ui/action'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import { Booking } from './booking'
import './pricing.css'

/** Número de WhatsApp de un enlace `wa.me`, si lo es. */
const chatOf = (url: string) => url.match(/^https:\/\/wa\.me\/(\d+)/)?.[1]

/**
 * Precios por persona y solicitud de reserva: fecha, viajeros y total. Si el botón del editor no
 * lleva a WhatsApp (o no hay número), se queda la tabla con ese botón.
 */
export const Pricing: Block<'pricing'> = ({ data, context }) => {
  const { text, market } = context
  const lowest = Math.min(...data.rows.map(row => row.price))
  // Una campaña tiene la fecha puesta: es el concepto de su único precio.
  const departure = context.page.template === 'campaign' && data.rows.length === 1 ? data.rows[0].label : undefined
  const whatsapp = data.button ? chatOf(data.button.url) : context.site.whatsapp
  return (
    <Section name="pricing" id="prices" title={data} align={alignOf(context)}>
      <div className="pricing">
        <div className="pricing__intro">
          <p className="pricing__title">{context.page.title}</p>
          <p className="pricing__from">
            {text.from} <strong>{price(lowest, data.currency, market.locale)}</strong> / {text.perPerson}
          </p>
          {whatsapp && data.rows.length === 1 && data.rows[0].note && (
            <p className="pricing__note">{data.rows[0].note}</p>
          )}
          {data.text && <p className="pricing__text">{data.text}</p>}
        </div>
        <div>
          {(data.rows.length > 1 || !whatsapp) && (
            <table>
              <thead>
                <tr>
                  <th scope="col">{text.group}</th>
                  <th scope="col">{text.priceFor}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, index) => (
                  <tr key={index}>
                    <th scope="row">
                      {row.label}
                      {row.note && <small>{row.note}</small>}
                    </th>
                    <td>{price(row.price, data.currency, market.locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {whatsapp ? (
            <Booking
              tour={context.page.title}
              rows={data.rows}
              currency={data.currency}
              label={data.button?.label ?? text.consult}
              whatsapp={whatsapp}
              departure={departure}
              market={market}
              text={text}
            />
          ) : (
            data.button && <Action link={data.button} variant="green" className="button--block button--upper" />
          )}
        </div>
      </div>
    </Section>
  )
}
