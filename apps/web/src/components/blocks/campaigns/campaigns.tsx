import type { Campaign } from '../../../../../../packages/contracts/content.ts'
import { dayCount, longDate, nightCount, price, type Messages } from '../../../lib/messages'
import type { Market } from '../../../lib/site'
import { Action } from '../../ui/action'
import { Icon } from '../../ui/icon'
import { Picture } from '../../ui/picture'
import { Section } from '../../ui/section'
import type { Block } from '../types'
import './campaigns.css'

/** Campañas activas: tarjetas horizontales con foto, datos de la salida, precio y dos botones. */
export const Campaigns: Block<'campaigns'> = ({ data, context }) => (
  <Section name="campaigns" title={data} lead={data.text}>
    <ul className="campaigns">
      {data.items.map((item, index) => (
        <CampaignCard key={index} campaign={item} market={context.market} text={context.text} />
      ))}
    </ul>
  </Section>
)

function CampaignCard({ campaign, market, text }: { campaign: Campaign; market: Market; text: Messages }) {
  const { days, nights } = campaign
  const duration = [days && dayCount(days, text), nights !== undefined && nightCount(nights, text)]
    .filter(Boolean)
    .join(' / ')
  return (
    <li className="campaign">
      <div className="campaign__media">
        {campaign.image && <Picture image={campaign.image} />}
        {campaign.badge && <span className="campaign__badge">{campaign.badge}</span>}
      </div>

      <div className="campaign__body">
        <div className="campaign__head">
          {(campaign.destinations || duration) && (
            <p className="campaign__kicker">{[campaign.destinations, duration].filter(Boolean).join(' · ')}</p>
          )}
          <h3 className="campaign__title">{campaign.name}</h3>
          {campaign.rating && (
            <p className="campaign__rating">
              <Icon name="star" />
              <strong>{campaign.rating.toLocaleString(market.locale, { minimumFractionDigits: 1 })}</strong>
              <span className="visually-hidden">{text.rating}</span>
            </p>
          )}
        </div>

        {(campaign.departure || campaign.modality || campaign.availability) && (
          <dl className="campaign__facts">
            {campaign.departure && (
              <div>
                <dt>
                  <Icon name="calendar" />
                  {text.departure}
                </dt>
                <dd>
                  <time dateTime={campaign.departure}>{longDate(campaign.departure, market.locale)}</time>
                </dd>
              </div>
            )}
            {campaign.modality && (
              <div>
                <dt>
                  <Icon name="travelers" />
                  {text.modality}
                </dt>
                <dd>{campaign.modality}</dd>
              </div>
            )}
            {campaign.availability && (
              <div className="campaign__availability">
                <dt>
                  <Icon name="clock" />
                  {text.availability}
                </dt>
                <dd>{campaign.availability}</dd>
              </div>
            )}
          </dl>
        )}

        {campaign.included.length > 0 && (
          <ul className="campaign__included" aria-label={text.included}>
            {campaign.included.map((service, position) => (
              <li key={position}>
                <Icon name="check" />
                {service}
              </li>
            ))}
          </ul>
        )}

        <div className="campaign__foot">
          {campaign.price !== undefined && (
            <p className="campaign__price">
              <span>{text.from}</span>
              <strong>{price(campaign.price, campaign.currency, market.locale)}</strong>
              <span>{text.perPerson}</span>
            </p>
          )}
          {(campaign.primary || campaign.secondary) && (
            <p className="campaign__actions">
              {campaign.secondary && <Action link={campaign.secondary} variant="outline" />}
              {campaign.primary && <Action link={campaign.primary} arrow />}
            </p>
          )}
        </div>
      </div>
    </li>
  )
}
