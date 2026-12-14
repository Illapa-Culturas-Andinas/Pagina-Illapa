import { price } from '../../../lib/messages'
import { Action } from '../../ui/action'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './pricing.css'

/** Precios por tamaño de grupo, en una tarjeta con su botón de reserva. */
export const Pricing: Block<'pricing'> = ({ data, context }) => {
  const { text, market } = context
  const lowest = Math.min(...data.rows.map(row => row.price))
  return (
    <Section name="pricing" id="prices" title={data} align={alignOf(context)}>
      <div className="pricing">
        <div className="pricing__intro">
          <p className="pricing__title">{context.page.title}</p>
          <p className="pricing__from">
            {text.from} <strong>{price(lowest, data.currency, market.locale)}</strong> / {text.perPerson}
          </p>
          {data.text && <p className="pricing__text">{data.text}</p>}
        </div>
        <div>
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
          {data.button && <Action link={data.button} variant="green" className="button--block button--upper" />}
        </div>
      </div>
    </Section>
  )
}
