import type { IconName, ItineraryDay } from '../../../../../../packages/contracts/content.ts'
import type { Messages } from '../../../lib/messages'
import { Icon } from '../../ui/icon'
import { Picture } from '../../ui/picture'
import { SectionTitle } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './itinerary.css'

const dayNumber = (index: number) => String(index + 1).padStart(2, '0')

function RouteDetails({ day, text }: { day: ItineraryDay; text: Messages }) {
  const details: { icon: IconName; label: string; value?: string }[] = [
    { icon: 'meals', label: text.meals, value: day.meals },
    { icon: 'bed', label: text.stay, value: day.accommodation },
    { icon: 'mountain', label: text.altitude, value: day.altitude },
  ]
  const shown = details.filter(item => item.value)
  if (!shown.length) return null
  return (
    <>
      <h4 className="itinerary__label">{text.routeDetails}</h4>
      <dl className="itinerary__details">
        {shown.map(item => (
          <div key={item.label}>
            <Icon name={item.icon} />
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

/**
 * Itinerario del tour. Si los días tienen resumen, primero se muestra la lista resumida y
 * después el detalle de cada día con sus fotos y los datos de la ruta.
 */
export const Itinerary: Block<'itinerary'> = ({ data, context }) => {
  const { text } = context
  const align = alignOf(context)
  const summarized = data.days.some(day => day.summary)
  return (
    <section className="section block-itinerary" id="itinerary">
      <div className="wrap">
        {summarized && (
          <>
            <SectionTitle heading={text.itinerarySummary} align={align} />
            <ol className="itinerary-summary">
              {data.days.map((day, index) => (
                <li key={index}>
                  <h3>
                    <span className="itinerary__day">
                      {text.dayLabel} {dayNumber(index)}:
                    </span>{' '}
                    {day.title}
                  </h3>
                  {day.summary && <p>{day.summary}</p>}
                </li>
              ))}
            </ol>
          </>
        )}
        <SectionTitle kicker={data.kicker} heading={data.heading ?? text.itineraryDetail} align={align} />
        {/* Los días son una secuencia real: lista ordenada. */}
        <ol className="itinerary">
          {data.days.map((day, index) => (
            <li key={index}>
              <h3>
                <span className="itinerary__day itinerary__day--pill">
                  {text.dayLabel} {dayNumber(index)}
                </span>{' '}
                {day.title}
              </h3>
              {day.description && <p>{day.description}</p>}
              {day.images.length > 0 && (
                <ul className="itinerary__images">
                  {day.images.map((image, position) => (
                    <li key={position}>
                      <Picture image={image} />
                    </li>
                  ))}
                </ul>
              )}
              <RouteDetails day={day} text={text} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
